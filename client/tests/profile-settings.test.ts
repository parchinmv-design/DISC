import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PublicProfile } from '../../shared/types.ts';
import { loadProfileSections } from '../src/profile-data.ts';
const profile: PublicProfile = {
  id: 3,
  username: 'Alice',
  role: 'newcomer',
  relationship: 'accepted',
  visibility: {
    showPersonalInfo: false,
    showAchievements: false,
    showReflexions: false,
    showInterlocutors: false,
  },
  invitations: { allowed: false, reason: 'disabled', resetsAt: '2026-10-28T00:00:00.000Z' },
};
function source(calls: string[]) {
  return {
    getUserObjects: async () => {
      calls.push('objects');
      return [];
    },
    getReflection: async () => {
      calls.push('stats');
      return { objects_created: 0, reflexions_given: 0, reactions_received: {} };
    },
    getAchievements: async () => {
      calls.push('achievements');
      return {
        achievements: [],
        unlockedCount: 0,
        currentRank: { id: 'a', name: 'A', minAchievements: 0, desc: '' },
        nextRank: null,
      };
    },
    getInterlocutors: async () => {
      calls.push('people');
      return [];
    },
    getUserReflexions: async () => {
      calls.push('reflexions');
      return [];
    },
  };
}
test('hidden profile sections never issue forbidden requests and a dialog remains accepted', async () => {
  const calls: string[] = [];
  const result = await loadProfileSections(profile, false, source(calls));
  assert.deepEqual(calls, ['objects']);
  assert.equal(result.stats, null);
  assert.equal(profile.relationship, 'accepted');
  assert.deepEqual(result.interlocutors, []);
});
test('each privacy flag gates only its corresponding section', async () => {
  const calls: string[] = [];
  await loadProfileSections(
    { ...profile, visibility: { ...profile.visibility, showReflexions: true } },
    false,
    source(calls),
  );
  assert.deepEqual(calls, ['objects', 'reflexions']);
});
test('an owner can always load every section', async () => {
  const calls: string[] = [];
  await loadProfileSections(profile, true, source(calls));
  assert.deepEqual(calls, ['objects', 'stats', 'achievements', 'people', 'reflexions']);
});
