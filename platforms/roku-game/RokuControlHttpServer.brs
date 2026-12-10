' Main-loop-driven Hs2d controller HTTP/WebSocket host.
' Serves pkg:/assets/controller/controller.{html,css,js} and accepts browser
' controller WebSocket clients at /ws?session=<token>. Hs2dControlInputManager
' drives this by calling run(), drain_events(), send(), and close_connection().
function RokuControlHttpServer() as object
  server = {}
  server._events = []
  server._drained_events = []
  server._connections = {}
  server._session_token = ""
  server._host = "0.0.0.0"
  server._port = 49280
  server._origin_host = ""
  server._is_started = false
  server._listen_socket = invalid
  server._port_obj = createObject("roMessagePort")
  server._next_connection_id = 1
  server._nl = chr(13) + chr(10)
  server._ws_accept_guid = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

  server.start = function(options as object) as void
    if m._is_started then return
    if options <> invalid
      if options.sessionToken <> invalid then m._session_token = options.sessionToken
      if options.port <> invalid then m._port = options.port
    end if

    ' The advertised URL must be reachable by phones on the LAN. Never use
    ' localhost (which would mean the phone itself); ask Roku for the active
    ' device address at the point the server starts instead.
    m._origin_host = m._device_ip_address()
    if m._origin_host = ""
      m._events.push({ type: "error", message: "controller device IP address unavailable" })
      return
    end if

    address = createObject("roSocketAddress")
    address.setAddress(m._host)
    address.setPort(m._port)
    listen = createObject("roStreamSocket")
    listen.setMessagePort(m._port_obj)
    listen.notifyReadable(true)
    listen.notifyException(true)
    listen.setAddress(address)
    if not listen.listen(8)
      m._events.push({ type: "error", message: "controller listen failed on port " + m._port.toStr() + ": " + listen.status().toStr() })
      return
    end if

    m._listen_socket = listen
    m._is_started = true
    m._events.push({ type: "listening", host: m._origin_host, port: m._port })
  end function

  server._device_ip_address = function() as string
    device_info = createObject("roDeviceInfo")
    if device_info = invalid then return ""

    connection_info = device_info.GetConnectionInfo()
    if connection_info <> invalid
      if m._is_advertisable_ip(connection_info.ip) then return connection_info.ip
    end if

    addresses = device_info.GetIPAddrs()
    if addresses = invalid then return ""

    preferred_interfaces = ["eth0", "eth1", "wlan0", "wlan1", "en0", "en1"]
    for each interface_name in preferred_interfaces
      ip = addresses[interface_name]
      if m._is_advertisable_ip(ip) then return ip
    end for
    for each interface_name in addresses
      ip = addresses[interface_name]
      if m._is_advertisable_ip(ip) then return ip
    end for
    return ""
  end function

  server._is_advertisable_ip = function(ip as dynamic) as boolean
    if ip = invalid then return false
    if type(ip) <> "String" and type(ip) <> "roString" then return false
    value = ip
    return value <> "" and value <> "localhost" and value <> "127.0.0.1" and value <> "0.0.0.0" and value <> "::" and value <> "::1"
  end function

  server.stop = function() as void
    if m._listen_socket <> invalid
      m._listen_socket.close()
      m._listen_socket = invalid
    end if
    for each id in m._connections
      m._connections[id].socket.close()
    end for
    m._events = []
    m._connections = {}
    m._is_started = false
  end function

  server.run = function() as void
    if not m._is_started then return
    for i = 0 to 8
      msg = m._port_obj.getMessage()
      if msg = invalid then exit for
      if type(msg) = "roSocketEvent"
        m._accept_ready_clients()
        m._read_ready_clients()
      end if
    end for
    m._accept_ready_clients()
    m._read_ready_clients()
  end function

  server.drain_events = function() as object
    events = m._events
    m._events = m._drained_events
    m._events.clear()
    m._drained_events = events
    return events
  end function

  server.send = function(connectionId as string, response as object) as void
    conn = m._connections[connectionId]
    if conn = invalid or not conn.isWebSocket then return
    json = FormatJson(response)
    m._send_ws_text(conn.socket, json)
  end function

  server.close_connection = function(connectionId as string) as void
    conn = m._connections[connectionId]
    if conn <> invalid
      conn.socket.close()
      m._connections.delete(connectionId)
    end if
    m._events.push({ type: "disconnect", connectionId: connectionId })
  end function

  server.get_http_origin = function() as string
    return "http://" + m._origin_host + ":" + m._port.toStr()
  end function

  server.get_websocket_url = function(sessionToken as string) as string
    return "ws://" + m._origin_host + ":" + m._port.toStr() + "/ws?session=" + sessionToken
  end function

  server._accept_ready_clients = function() as void
    if m._listen_socket = invalid then return
    while m._listen_socket.isReadable()
      socket = m._listen_socket.accept()
      if socket = invalid then exit while
      socket.setMessagePort(m._port_obj)
      socket.notifyReadable(true)
      socket.notifyException(true)
      connectionId = "roku-controller-" + m._next_connection_id.toStr()
      m._next_connection_id = m._next_connection_id + 1
      m._connections[connectionId] = {
        id: connectionId,
        socket: socket,
        buffer: "",
        isWebSocket: false,
      }
    end while
  end function

  server._read_ready_clients = function() as void
    stale = []
    for each id in m._connections
      conn = m._connections[id]
      socket = conn.socket
      if socket.isException()
        stale.push(id)
      else if socket.isReadable()
        if conn.isWebSocket
          if not m._read_ws(conn) then stale.push(id)
        else
          if not m._read_http(conn) then stale.push(id)
        end if
      end if
    end for
    for each id in stale
      if m._connections[id] <> invalid
        m._connections[id].socket.close()
        m._connections.delete(id)
        m._events.push({ type: "disconnect", connectionId: id })
      end if
    end for
  end function

  server._read_http = function(conn as object) as boolean
    available = conn.socket.getCountRcvBuf()
    if available <= 0 then return true
    conn.buffer = conn.buffer + conn.socket.receiveStr(available)
    if instr(1, conn.buffer, m._nl + m._nl) = 0 then return true

    request = conn.buffer
    firstLineEnd = instr(1, request, m._nl)
    if firstLineEnd <= 0 then return false
    firstLine = left(request, firstLineEnd - 1)
    parts = firstLine.split(" ")
    if parts.count() < 2 then return false
    method = ucase(parts[0])
    target = parts[1]

    if method <> "GET"
      m._send_http(conn.socket, 405, "text/plain; charset=utf-8", "Method not allowed")
      return false
    end if

    if left(target, 3) = "/ws"
      return m._upgrade_websocket(conn, request, target)
    end if

    body = invalid
    contentType = "text/plain; charset=utf-8"
    if left(target, 11) = "/controller"
      fileName = "controller.html"
      if target = "/controller/controller.css" then fileName = "controller.css"
      if target = "/controller/controller.js" then fileName = "controller.js"
      if fileName = "controller.css" then contentType = "text/css; charset=utf-8"
      if fileName = "controller.js" then contentType = "application/javascript; charset=utf-8"
      body = ReadAsciiFile("pkg:/assets/controller/" + fileName)
    end if

    if body = invalid or body = ""
      m._send_http(conn.socket, 404, "text/plain; charset=utf-8", "Not found")
    else
      m._send_http(conn.socket, 200, contentType, body)
    end if
    return false
  end function

  server._upgrade_websocket = function(conn as object, request as string, target as string) as boolean
    if m._query_value(target, "session") <> m._session_token
      m._send_http(conn.socket, 403, "text/plain; charset=utf-8", "Invalid session")
      return false
    end if
    key = m._header_value(request, "sec-websocket-key")
    if key = ""
      m._send_http(conn.socket, 400, "text/plain; charset=utf-8", "Missing websocket key")
      return false
    end if
    acceptBytes = createObject("roByteArray")
    acceptBytes.fromAsciiString(key + m._ws_accept_guid)
    digest = createObject("roEVPDigest")
    digest.setup("sha1")
    ' roEVPDigest.process() returns a hex string, but RFC 6455 requires
    ' Sec-WebSocket-Accept = base64(sha1(key + guid)). Re-decode the hex into
    ' raw bytes, then base64-encode so browsers/ws clients accept the upgrade.
    digestHex = digest.process(acceptBytes)
    digestBytes = createObject("roByteArray")
    digestBytes.fromHexString(digestHex)
    accept = digestBytes.toBase64String()
    response = "HTTP/1.1 101 Switching Protocols" + m._nl
    response = response + "Upgrade: websocket" + m._nl
    response = response + "Connection: Upgrade" + m._nl
    response = response + "Sec-WebSocket-Accept: " + accept + m._nl + m._nl
    conn.socket.sendStr(response)
    conn.isWebSocket = true
    conn.buffer = ""
    return true
  end function

  server._read_ws = function(conn as object) as boolean
    available = conn.socket.getCountRcvBuf()
    if available <= 0 then return true
    bytes = createObject("roByteArray")
    bytes[available - 1] = 0
    received = conn.socket.receive(bytes, 0, available)
    if received <= 0 then return false
    index = 0
    while index + 2 <= received
      first = bytes[index]
      second = bytes[index + 1]
      opcode = first and &h0f
      masked = (second and &h80) <> 0
      length = second and &h7f
      index = index + 2
      if length = 126
        if index + 2 > received then return true
        length = ((bytes[index] and &hff) << 8) or (bytes[index + 1] and &hff)
        index = index + 2
      else if length = 127
        return false
      end if
      mask = invalid
      if masked
        if index + 4 > received then return true
        mask = [bytes[index], bytes[index + 1], bytes[index + 2], bytes[index + 3]]
        index = index + 4
      end if
      if index + length > received then return true
      payload = createObject("roByteArray")
      for i = 0 to length - 1
        b = bytes[index + i]
        if masked then b = (b or mask[i mod 4]) and not (b and mask[i mod 4])
        payload.push(b)
      end for
      index = index + length

      if opcode = 8 then return false
      if opcode = 9
        m._send_ws_frame(conn.socket, 10, payload)
      else if opcode = 1
        messageText = payload.toAsciiString()
        message = ParseJson(messageText)
        if message <> invalid
          m._events.push({ type: "message", connectionId: conn.id, message: message })
        end if
      end if
    end while
    return true
  end function

  server._send_ws_text = function(socket as object, text as string) as void
    payload = createObject("roByteArray")
    payload.fromAsciiString(text)
    m._send_ws_frame(socket, 1, payload)
  end function

  server._send_ws_frame = function(socket as object, opcode as integer, payload as object) as void
    frame = createObject("roByteArray")
    frame.push(&h80 or opcode)
    length = payload.count()
    if length < 126
      frame.push(length)
    else
      frame.push(126)
      frame.push((length >> 8) and &hff)
      frame.push(length and &hff)
    end if
    for i = 0 to length - 1
      frame.push(payload[i])
    end for
    socket.send(frame, 0, frame.count())
  end function

  server._send_http = function(socket as object, status as integer, contentType as string, body as string) as void
    label = "OK"
    if status = 400 then label = "Bad Request"
    if status = 403 then label = "Forbidden"
    if status = 404 then label = "Not Found"
    if status = 405 then label = "Method Not Allowed"
    response = "HTTP/1.1 " + status.toStr() + " " + label + m._nl
    response = response + "Content-Type: " + contentType + m._nl
    response = response + "Content-Length: " + body.len().toStr() + m._nl
    response = response + "Cache-Control: no-store" + m._nl
    response = response + "Access-Control-Allow-Origin: *" + m._nl
    response = response + "Connection: close" + m._nl + m._nl + body
    socket.sendStr(response)
  end function

  server._header_value = function(request as string, name as string) as string
    wanted = lcase(name)
    lines = request.split(m._nl)
    for each line in lines
      colon = instr(1, line, ":")
      if colon > 0
        key = lcase(left(line, colon - 1).trim())
        if key = wanted then return mid(line, colon + 1).trim()
      end if
    end for
    return ""
  end function

  server._query_value = function(target as string, name as string) as string
    q = instr(1, target, "?")
    if q <= 0 then return ""
    query = mid(target, q + 1)
    parts = query.split("&")
    for each part in parts
      eq = instr(1, part, "=")
      if eq > 0 and left(part, eq - 1) = name then return mid(part, eq + 1)
    end for
    return ""
  end function

  return server
end function
