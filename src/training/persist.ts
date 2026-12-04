import { getAll, loadProfile, put, remove, saveProfile, uid } from '../data/db';
import type { ExerciseResult, QueueItem, Recording } from '../data/types';
import type { TaskResult } from '../components/TaskRunner';
import { applySkillUpdates } from './coach';
import { summarizeTrack } from '../audio/recorder';
import { getExercise } from './exercises';

export async function saveExerciseResult(exerciseId: string, level: number, r: TaskResult) {
  const now = Date.now();
  const res: ExerciseResult = {
    id: uid(),
    updatedAt: now,
    exerciseId,
    date: now,
    level,
    score: r.score,
    skills: r.skills,
    feedback: r.feedback,
    durationSec: Math.round(r.durationSec),
  };
  await put('exerciseResults', res);
  const p = await loadProfile();
  await saveProfile(applySkillUpdates(p, r.skills, 0.2));
  if (r.recording && r.recording.blob.size > 0) {
    const ex = getExercise(exerciseId);
    await saveRecording(r.recording, { name: `${ex?.title ?? exerciseId} (Stufe ${level})`, exerciseId, score: r.score });
  }
  // a postponed exercise that is now done leaves the "later" queue
  const queue = await getAll('queue');
  const done = queue.filter((q) => q.exerciseId === exerciseId).map((q) => q.id);
  if (done.length) await remove('queue', done);
  return res;
}

export async function saveRecording(
  rec: { blob: Blob; durationSec: number; pitchTrack: (number | null)[]; mimeType: string },
  meta: { name: string; exerciseId?: string; songId?: string; score?: number },
) {
  const id = uid();
  const now = Date.now();
  const r: Recording = {
    id,
    updatedAt: now,
    name: meta.name,
    date: now,
    exerciseId: meta.exerciseId,
    songId: meta.songId,
    mimeType: rec.mimeType,
    durationSec: rec.durationSec,
    pitchTrack: rec.pitchTrack,
    summary: summarizeTrack(rec.pitchTrack),
    score: meta.score,
  };
  await put('recordingBlobs', { id, blob: rec.blob });
  await put('recordings', r);
  return r;
}

export async function postpone(exerciseId: string, reason = 'Von dir für später gemerkt') {
  const queue = await getAll('queue');
  if (queue.some((q) => q.exerciseId === exerciseId)) return;
  const q: QueueItem = { id: uid(), updatedAt: Date.now(), exerciseId, addedAt: Date.now(), reason, source: 'later' };
  await put('queue', q);
}
