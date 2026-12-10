(function () {
  var params = new URLSearchParams(window.location.search);
  var session = params.get('session') || '';
  var requestedPlayerIndex = params.get('player');
  var deviceStorageKey = 'hs2d-controller-device-id:' + session + ':' + (requestedPlayerIndex === null ? 'auto' : requestedPlayerIndex);
  var deviceId = sessionStorage.getItem(deviceStorageKey);
  if (!deviceId) {
    deviceId = 'web-window-' + createId();
    sessionStorage.setItem(deviceStorageKey, deviceId);
  }
  var playerIndex = -1;
  var pressed = {};
  var wsScheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  var ws = new WebSocket(wsScheme + '//' + window.location.host + '/ws?session=' + encodeURIComponent(session));
  var label = document.getElementById('connectionLabel');
  var playerLabel = document.getElementById('playerLabel');
  var stick = document.getElementById('stick');
  var controller = document.querySelector('.controller');
  var motionToggle = document.getElementById('motionToggle');
  var motionStatus = document.getElementById('motionStatus');
  var activeStickPointerId = null;
  var activeButtonPointers = {};
  var motionConfig = null;
  var motionEnabled = false;
  var motionBaseline = null;
  var latestDeviceMotion = null;
  var lastMotionSentAt = 0;

  function createId() {
    if (window.crypto && window.crypto.randomUUID) {
      return window.crypto.randomUUID();
    }
    return Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
  }

  function send(message) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  function sendInput(control, phase, x, y, motion) {
    send({ type: 'input', playerIndex: playerIndex, control: control, phase: phase, x: x || 0, y: y || 0, value: Math.max(Math.abs(x || 0), Math.abs(y || 0)), motion: motion, timestamp: Date.now() });
  }

  function setLabel(text) {
    if (label) label.textContent = text;
  }

  ws.addEventListener('open', function () {
    setLabel('Connected');
    send({ type: 'hello', deviceId: deviceId, label: 'Controller', requestedPlayerIndex: requestedPlayerIndex === null ? undefined : Number(requestedPlayerIndex) });
  });
  ws.addEventListener('message', function (event) {
    var data = JSON.parse(event.data);
    if (data.type === 'paired') {
      playerIndex = data.playerIndex;
      if (playerLabel) playerLabel.textContent = 'Player ' + String(playerIndex + 1);
      applyPresentation(data.presentation);
    }
    if (data.type === 'presentation') applyPresentation(data.presentation);
    if (data.type === 'rejected') setLabel('Rejected: ' + data.reason);
  });
  ws.addEventListener('close', function () { setLabel('Disconnected'); });

  function bindButton(button) {
    var control = button.getAttribute('data-button');
    function releaseButton(event) {
      var pointerId = event && event.pointerId !== undefined ? String(event.pointerId) : '';
      if (!pointerId || activeButtonPointers[pointerId] !== control) return;
      delete activeButtonPointers[pointerId];
      if (event) event.preventDefault();
      sendInput(control, 'release');
    }
    button.addEventListener('pointerdown', function (event) {
      event.preventDefault();
      var pointerId = String(event.pointerId);
      if (activeButtonPointers[pointerId]) return;
      activeButtonPointers[pointerId] = control;
      if (button.setPointerCapture) button.setPointerCapture(event.pointerId);
      sendInput(control, 'press');
    });
    button.addEventListener('pointerup', releaseButton);
    button.addEventListener('pointercancel', releaseButton);
    button.addEventListener('lostpointercapture', releaseButton);
  }

  function releaseAllButtons() {
    Object.keys(activeButtonPointers).forEach(function (pointerId) {
      var control = activeButtonPointers[pointerId];
      delete activeButtonPointers[pointerId];
      sendInput(control, 'release');
    });
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-button]'), bindButton);

  function applyPresentation(presentation) {
    if (!presentation) return;
    applyControllerTheme(presentation.id);
    if (presentation.state) {
      Object.keys(presentation.state).forEach(function (key) {
        Array.prototype.forEach.call(document.querySelectorAll('[data-hs2d-state="' + key + '"]'), function (node) {
          node.textContent = String(presentation.state[key]);
        });
      });
    }
    motionConfig = presentation.motion || null;
    if (presentation.buttonLabels) {
      Object.keys(presentation.buttonLabels).forEach(function (control) {
        var button = document.querySelector('[data-button="' + control + '"]');
        if (button) button.textContent = String(presentation.buttonLabels[control]);
      });
    }
    if (motionToggle) {
      motionToggle.hidden = !motionConfig;
      motionToggle.textContent = motionEnabled
        ? (motionConfig && motionConfig.disableLabel ? motionConfig.disableLabel : 'Use joystick')
        : (motionConfig && motionConfig.enableLabel ? motionConfig.enableLabel : 'Use motion');
    }
    if (!motionConfig && motionEnabled) disableMotion();
  }

  function applyControllerTheme(id) {
    if (!controller) return;
    var outrun = id === 'outrun';
    controller.classList.remove('controller-generic', 'controller-outrun');
    controller.classList.add(outrun ? 'controller-outrun' : 'controller-generic');
    var outrunHud = document.querySelector('.outrun-hud');
    var outrunActions = document.querySelector('.outrun-actions');
    if (outrunHud) outrunHud.hidden = !outrun;
    if (outrunActions) outrunActions.hidden = !outrun;
  }

  if (motionToggle) motionToggle.addEventListener('click', function (event) {
    event.preventDefault();
    if (motionEnabled) disableMotion();
    else enableMotion();
  });

  function enableMotion() {
    if (!motionConfig) return;
    if (!window.isSecureContext) {
      if (motionStatus) { motionStatus.hidden = false; motionStatus.textContent = 'Motion requires a secure HTTPS controller'; }
      return;
    }
    var orientationEvent = window.DeviceOrientationEvent;
    var motionEvent = window.DeviceMotionEvent;
    if (!orientationEvent) {
      if (motionStatus) { motionStatus.hidden = false; motionStatus.textContent = 'Motion is not available in this browser'; }
      return;
    }
    var requests = [];
    if (orientationEvent && typeof orientationEvent.requestPermission === 'function') requests.push(orientationEvent.requestPermission());
    if (motionEvent && typeof motionEvent.requestPermission === 'function') requests.push(motionEvent.requestPermission());
    Promise.all(requests).then(function (results) {
      for (var i = 0; i < results.length; i++) {
        if (results[i] !== 'granted') throw new Error('permission denied');
      }
      motionEnabled = true;
      motionBaseline = null;
      if (controller) controller.classList.add('motion-enabled');
      if (motionStatus) { motionStatus.hidden = false; motionStatus.textContent = 'Move the phone to calibrate'; }
      motionToggle.textContent = motionConfig.disableLabel || 'Use joystick';
      window.addEventListener('deviceorientation', handleDeviceOrientation);
      window.addEventListener('devicemotion', handleDeviceMotion);
    }).catch(function () {
      if (motionStatus) { motionStatus.hidden = false; motionStatus.textContent = 'Motion permission was not granted'; }
    });
  }

  function disableMotion() {
    window.removeEventListener('deviceorientation', handleDeviceOrientation);
    window.removeEventListener('devicemotion', handleDeviceMotion);
    motionEnabled = false;
    motionBaseline = null;
    latestDeviceMotion = null;
    if (controller) controller.classList.remove('motion-enabled');
    if (motionStatus) motionStatus.hidden = true;
    if (motionToggle) motionToggle.textContent = motionConfig && motionConfig.enableLabel ? motionConfig.enableLabel : 'Use motion';
    if (motionConfig) sendInput(motionConfig.control, 'release', 0, 0);
  }

  function handleDeviceMotion(event) {
    latestDeviceMotion = event;
  }

  function handleDeviceOrientation(event) {
    if (!motionEnabled || !motionConfig) return;
    var now = Date.now();
    if (now - lastMotionSentAt < 32) return;
    var screenAngle = getScreenOrientation();
    var roll = getScreenRelativeRoll(event.beta, event.gamma, screenAngle, latestDeviceMotion);
    if (roll === null) return;
    if (motionBaseline === null) {
      motionBaseline = roll;
      if (motionStatus) motionStatus.textContent = 'Motion steering active';
    }
    var range = Math.max(10, Number(motionConfig.rangeDegrees) || 45);
    var x = clamp(normalizeAngle(roll - motionBaseline) / range, -1, 1);
    if (motionConfig.invertX) x = -x;
    lastMotionSentAt = now;
    sendInput(motionConfig.control, 'axis', x, 0, createMotionSample(event, latestDeviceMotion, screenAngle));
  }

  function getScreenOrientation() {
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') return window.screen.orientation.angle;
    return typeof window.orientation === 'number' ? window.orientation : 0;
  }

  function getScreenRelativeRoll(beta, gamma, screenAngle, deviceMotion) {
    var gravity = deviceMotion && deviceMotion.accelerationIncludingGravity;
    if (gravity && typeof gravity.x === 'number' && typeof gravity.y === 'number' && Math.abs(gravity.x) + Math.abs(gravity.y) > 2) {
      return Math.atan2(gravity.x, -gravity.y) * 180 / Math.PI;
    }
    if (typeof beta !== 'number' || typeof gamma !== 'number') return null;
    var angle = ((screenAngle % 360) + 360) % 360;
    if (angle === 90) return beta;
    if (angle === 270) return -beta;
    if (angle === 180) return -gamma;
    return gamma;
  }

  function createMotionSample(orientation, deviceMotion, screenAngle) {
    var rotation = deviceMotion && deviceMotion.rotationRate;
    var acceleration = deviceMotion && deviceMotion.acceleration;
    var gravity = deviceMotion && deviceMotion.accelerationIncludingGravity;
    return {
      orientationAlpha: numberOrUndefined(orientation.alpha), orientationBeta: numberOrUndefined(orientation.beta), orientationGamma: numberOrUndefined(orientation.gamma),
      rotationAlpha: numberOrUndefined(rotation && rotation.alpha), rotationBeta: numberOrUndefined(rotation && rotation.beta), rotationGamma: numberOrUndefined(rotation && rotation.gamma),
      accelerationX: numberOrUndefined(acceleration && acceleration.x), accelerationY: numberOrUndefined(acceleration && acceleration.y), accelerationZ: numberOrUndefined(acceleration && acceleration.z),
      accelerationIncludingGravityX: numberOrUndefined(gravity && gravity.x), accelerationIncludingGravityY: numberOrUndefined(gravity && gravity.y), accelerationIncludingGravityZ: numberOrUndefined(gravity && gravity.z),
      interval: numberOrUndefined(deviceMotion && deviceMotion.interval), screenOrientation: screenAngle
    };
  }

  function numberOrUndefined(value) { return typeof value === 'number' && isFinite(value) ? value : undefined; }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function normalizeAngle(value) { while (value > 180) value -= 360; while (value < -180) value += 360; return value; }

  if (stick) {
    stick.addEventListener('pointerdown', beginStick);
    stick.addEventListener('pointermove', handleStick);
    stick.addEventListener('pointerup', releaseStick);
    stick.addEventListener('pointercancel', releaseStick);
    stick.addEventListener('lostpointercapture', releaseStick);
    stick.addEventListener('pointerleave', releaseStickWhenNotCaptured);
    document.addEventListener('pointerup', releaseStick);
    document.addEventListener('pointercancel', releaseStick);
    window.addEventListener('blur', function () { releaseStick(); releaseAllButtons(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { releaseStick(); releaseAllButtons(); if (motionEnabled) disableMotion(); }
    });
  }

  function beginStick(event) {
    activeStickPointerId = event.pointerId;
    if (stick.setPointerCapture) {
      stick.setPointerCapture(event.pointerId);
    }
    handleStick(event);
  }

  function handleStick(event) {
    if (activeStickPointerId === null) {
      stick.style.setProperty('--stick-x', '0px');
      stick.style.setProperty('--stick-y', '0px');
      return;
    }
    if (event.pointerId !== activeStickPointerId) return;
    event.preventDefault();
    var rect = stick.getBoundingClientRect();
    var x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    var y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
    stick.style.setProperty('--stick-x', String(x * 48) + 'px');
    stick.style.setProperty('--stick-y', String(y * 48) + 'px');
    sendInput('leftStick', 'axis', x, y);
  }

  function releaseStick(event) {
    if (activeStickPointerId === null) return;
    if (event && activeStickPointerId !== null && event.pointerId !== undefined && event.pointerId !== activeStickPointerId) return;
    if (activeStickPointerId !== null && stick.releasePointerCapture && stick.hasPointerCapture && stick.hasPointerCapture(activeStickPointerId)) {
      stick.releasePointerCapture(activeStickPointerId);
    }
    activeStickPointerId = null;
    stick.style.setProperty('--stick-x', '0px');
    stick.style.setProperty('--stick-y', '0px');
    sendInput('leftStick', 'release', 0, 0);
  }

  function releaseStickWhenNotCaptured(event) {
    if (!stick.hasPointerCapture || !stick.hasPointerCapture(event.pointerId)) {
      releaseStick(event);
    }
  }

  var keyBindings = {
    ArrowUp: ['leftStick', 0, -1], KeyW: ['leftStick', 0, -1],
    ArrowDown: ['leftStick', 0, 1], KeyS: ['leftStick', 0, 1],
    ArrowLeft: ['leftStick', -1, 0], KeyA: ['leftStick', -1, 0],
    ArrowRight: ['leftStick', 1, 0], KeyD: ['leftStick', 1, 0],
    Enter: ['a'], Space: ['a'], Escape: ['back'], Backspace: ['back'],
    KeyJ: ['b'], KeyK: ['x'], KeyL: ['y'],
    ShiftLeft: ['leftShoulder'], ShiftRight: ['rightShoulder']
  };

  window.addEventListener('keydown', function (event) {
    var binding = keyBindings[event.code] || keyBindings[event.key];
    if (!binding || pressed[event.code]) return;
    pressed[event.code] = true;
    event.preventDefault();
    sendInput(binding[0], binding[0] === 'leftStick' ? 'axis' : 'press', binding[1], binding[2]);
  });
  window.addEventListener('keyup', function (event) {
    var binding = keyBindings[event.code] || keyBindings[event.key];
    if (!binding) return;
    pressed[event.code] = false;
    event.preventDefault();
    sendInput(binding[0], 'release', 0, 0);
  });
  ['dblclick', 'contextmenu', 'dragstart', 'selectstart', 'gesturestart'].forEach(function (type) {
    document.addEventListener(type, function (event) { event.preventDefault(); }, { passive: false });
  });
  window.setInterval(function () { send({ type: 'heartbeat', timestamp: Date.now() }); }, 5000);
}());
