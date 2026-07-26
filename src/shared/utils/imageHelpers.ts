import { TMDB_IMAGE_BASE_URL, TMDB_IMAGE_SIZES } from '@/shared/constants/api';

type ImageType = 'poster' | 'backdrop' | 'profile' | 'logo';
type ImageSize = 'small' | 'medium' | 'large' | 'original';

export function getTMDBImageUrl(
  path: string | null,
  type: ImageType = 'poster',
  size: ImageSize = 'medium',
): string | null {
  if (!path) return null;
  const sizeMap = TMDB_IMAGE_SIZES[type];
  const selectedSize = sizeMap[size] ?? sizeMap.medium;
  return `${TMDB_IMAGE_BASE_URL}/${selectedSize}${path}`;
}

export function getPosterUrl(
  path: string | null,
  size: ImageSize = 'medium',
): string | null {
  return getTMDBImageUrl(path, 'poster', size);
}

export function getBackdropUrl(
  path: string | null,
  size: ImageSize = 'large',
): string | null {
  return getTMDBImageUrl(path, 'backdrop', size);
}

export function getProfileUrl(
  path: string | null,
  size: ImageSize = 'medium',
): string | null {
  return getTMDBImageUrl(path, 'profile', size);
}

export function getFallbackPoster(): string {
  return '/images/poster-fallback.svg';
}

export function getFallbackBackdrop(): string {
  return '/images/backdrop-fallback.svg';
}

export function getFallbackProfile(): string {
  return '/images/profile-fallback.svg';
}