import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HELP_FILMS_ORIGIN, HELP_VARIANTS, HELP_VIDEOS, helpFilmFile, helpFilmUrl } from '../src';

describe('the help films', () => {
  it('are named once each', () => {
    const ids = HELP_VIDEOS.map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  // The id is a file name on the films' site and in the recorder's folder: a
  // space or a slash would put the film somewhere the app never looks.
  it('have ids that are plain file names', () => {
    for (const v of HELP_VIDEOS) expect(v.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('cover everyone, managers and admins', () => {
    expect(new Set(HELP_VIDEOS.map((v) => v.audience))).toEqual(new Set(['everyone', 'manager', 'admin']));
  });

  it('are played from the films’ own site, one file per cut and kind', () => {
    expect(helpFilmFile('board', 'phone', 'video')).toBe('board-phone.mp4');
    expect(helpFilmFile('board', 'computer', 'captions')).toBe('board-computer.vtt');
    expect(helpFilmUrl('board', 'phone', 'video')).toBe(`${HELP_FILMS_ORIGIN}/board-phone.mp4`);
    expect(HELP_FILMS_ORIGIN).toMatch(/^https:\/\/[^/]+$/);
    expect(HELP_VARIANTS).toEqual(['phone', 'computer']);
  });

  // `films publish` deploys to the site ci-tools.json names; the app plays from this one.
  it('are published to the site they are played from', () => {
    const settings = JSON.parse(readFileSync(join(__dirname, '../../../ci-tools.json'), 'utf8'));
    expect(`https://${settings.films.publish.firebase}.web.app`).toBe(HELP_FILMS_ORIGIN);
  });
});
