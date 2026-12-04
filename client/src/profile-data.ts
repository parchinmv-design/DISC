import type { PublicProfile } from '../../shared/types';
import { api } from './api';
type Source = Pick<
  typeof api,
  'getReflection' | 'getAchievements' | 'getUserObjects' | 'getInterlocutors' | 'getUserReflexions'
>;
/** The profile metadata must be loaded first: private endpoints are never requested speculatively. */
export async function loadProfileSections(profile: PublicProfile, isSelf: boolean, source: Source = api) {
  const visibility = profile.visibility;
  const [objects, stats, achievements, interlocutors, reflexions] = await Promise.all([
    source.getUserObjects(profile.id),
    isSelf || visibility.showPersonalInfo ? source.getReflection(profile.id) : null,
    isSelf || visibility.showAchievements ? source.getAchievements(profile.id) : null,
    isSelf || visibility.showInterlocutors ? source.getInterlocutors(profile.id) : [],
    isSelf || visibility.showReflexions ? source.getUserReflexions(profile.id) : [],
  ]);
  return { objects, stats, achievements, interlocutors, reflexions };
}
