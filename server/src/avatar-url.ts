export function avatarUrl(userId: number, version: string | null | undefined): string | null {
  return version ? `/api/avatars/${userId}/${version}` : null;
}
