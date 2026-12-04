import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { BackupError, createBackup, parseBackup, restoreBackup } from './backup';
import { clearStores, ALL_STORES, getAll, put, loadSettings, saveSettings } from './db';

// restoreBackup dispatches an event on window
vi.stubGlobal('window', { dispatchEvent: () => true });

async function zipBytes(b: Blob) {
  return new Uint8Array(await b.arrayBuffer());
}

describe('backup', () => {
  beforeEach(async () => {
    await clearStores(ALL_STORES);
  });

  it('round-trips data (export → wipe → restore)', async () => {
    await saveSettings({ name: 'Test', referenceA4: 442 });
    await put('exerciseResults', { id: 'r1', updatedAt: 1, exerciseId: 'scale-5', date: 1, level: 2, score: 77, skills: { accuracy: 77 }, feedback: [], durationSec: 30 });
    await put('recordings', { id: 'a1', updatedAt: 1, name: 'Take 1', date: 1, mimeType: 'audio/webm', durationSec: 2, pitchTrack: [60, null], summary: { voicedRatio: 0.5, lowest: 60, highest: 60, medianMidi: 60, meanCentsToNearest: 0, stabilityCents: 0 } });
    await put('recordingBlobs', { id: 'a1', blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }) });

    const zip = await createBackup('full');
    await clearStores(ALL_STORES);
    expect((await getAll('exerciseResults')).length).toBe(0);

    const res = await restoreBackup(zip, 'replace');
    expect(res.written).toBeGreaterThan(3);
    expect((await loadSettings()).referenceA4).toBe(442);
    expect((await getAll('exerciseResults'))[0].score).toBe(77);
    const blobs = await getAll('recordingBlobs');
    expect(blobs.length).toBe(1);
    expect(new Uint8Array(await blobs[0].blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  it('merge keeps the newer record', async () => {
    await put('queue', { id: 'q1', updatedAt: 100, exerciseId: 'old', addedAt: 1, reason: '', source: 'later' });
    const zip = await createBackup('data');
    await put('queue', { id: 'q1', updatedAt: 200, exerciseId: 'new', addedAt: 1, reason: '', source: 'later' });
    await restoreBackup(zip, 'merge');
    expect((await getAll('queue'))[0].exerciseId).toBe('new');
  });

  it('data-only backup contains no audio', async () => {
    await put('recordingBlobs', { id: 'a1', blob: new Blob([new Uint8Array([1])]) });
    const p = parseBackup(await zipBytes(await createBackup('data')));
    expect(p.audio.length).toBe(0);
  });

  it('rejects non-zip files with a clear message', () => {
    expect(() => parseBackup(strToU8('hello'))).toThrow(BackupError);
    expect(() => parseBackup(strToU8('hello'))).toThrow(/kein gültiges Backup/);
  });

  it('rejects foreign zip files', () => {
    const z = zipSync({ 'manifest.json': strToU8(JSON.stringify({ format: 'other', version: 1 })) });
    expect(() => parseBackup(z)).toThrow(/nicht aus dem Gesangscoach/);
  });

  it('rejects newer versions and corrupt data', () => {
    const newer = zipSync({ 'manifest.json': strToU8(JSON.stringify({ format: 'gesangscoach-backup', version: 99 })), 'data.json': strToU8('{}') });
    expect(() => parseBackup(newer)).toThrow(/Version 99/);
    const corrupt = zipSync({ 'manifest.json': strToU8(JSON.stringify({ format: 'gesangscoach-backup', version: 1, counts: {} })), 'data.json': strToU8('{oops') });
    expect(() => parseBackup(corrupt)).toThrow(/beschädigt/);
  });

  it('detects missing audio files', () => {
    const z = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'gesangscoach-backup', version: 1, kind: 'full', counts: { recordingBlobs: 2 }, mimeTypes: {} })),
      'data.json': strToU8('{}'),
    });
    expect(() => parseBackup(z)).toThrow(/unvollständig/);
  });
});
