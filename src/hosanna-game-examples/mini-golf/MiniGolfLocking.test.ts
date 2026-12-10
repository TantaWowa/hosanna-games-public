import { describe, expect, it, vi } from 'vitest';
import type { GameExampleContext } from '../types';
import { getCourseStars, saveCourseStars, unlockNextCourse } from './MiniGolfScenes';

type StubContext = GameExampleContext & { updateSetting: ReturnType<typeof vi.fn> };

function contextWith(settings: Record<string, unknown>): StubContext {
  return {
    settings,
    updateSetting: vi.fn((key: string, value: number) => {
      settings[key] = value;
    }),
  } as unknown as StubContext;
}

describe('mini-golf course locking', () => {
  it('completing the newest unlocked course unlocks the next one', () => {
    const context = contextWith({});
    unlockNextCourse(context, 0);
    expect(context.updateSetting).toHaveBeenCalledWith('miniGolfUnlockedCourses', 2);
  });

  it('replaying an earlier course never reduces progression', () => {
    const context = contextWith({ miniGolfUnlockedCourses: 4 });
    unlockNextCourse(context, 0);
    unlockNextCourse(context, 2);
    expect(context.updateSetting).not.toHaveBeenCalled();
  });

  it('treats invalid persisted values as one unlocked course', () => {
    const context = contextWith({ miniGolfUnlockedCourses: 'corrupt' });
    unlockNextCourse(context, 0);
    expect(context.updateSetting).toHaveBeenCalledWith('miniGolfUnlockedCourses', 2);
  });

  it('OR-merges persisted course stars and writes only on change', () => {
    const context = contextWith({ miniGolfCourseStars2: 2 });

    saveCourseStars(context, 2, 5);

    expect(context.updateSetting).toHaveBeenCalledWith('miniGolfCourseStars2', 7);
    expect(getCourseStars(context, 2)).toBe(7);

    context.updateSetting.mockClear();
    saveCourseStars(context, 2, 1);

    expect(context.updateSetting).not.toHaveBeenCalled();
  });
});
