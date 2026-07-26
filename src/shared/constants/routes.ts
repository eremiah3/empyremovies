export const ROUTES = {
  // Public (guest-only)
  LOGIN: '/login',
  SIGNUP: '/signup',
  FORGOT_PASSWORD: '/forgot-password',

  // Protected (all authenticated users)
  HOME: '/',
  SEARCH: '/search',
  CATEGORIES: '/categories',
  CATEGORY: '/category/:genreId',
  MOVIE_DETAILS: '/movie/:id',
  TV_DETAILS: '/tv/:id',
  WATCHLIST: '/watchlist',
  FAVORITES: '/favorites',
  DASHBOARD: '/dashboard',
  NOTIFICATIONS: '/notifications',
  UPGRADE: '/upgrade',

  // Admin only
  ADMIN_OVERVIEW: '/admin',
  ADMIN_USERS: '/admin/users',
  ADMIN_PREMIUM: '/admin/premium',
  ADMIN_SUBSCRIPTIONS: '/admin/subscriptions',
  ADMIN_PAYMENTS: '/admin/payments',
  ADMIN_PAYMENT_REQUESTS: '/admin/payment-requests',
  ADMIN_ANNOUNCEMENTS: '/admin/announcements',
  ADMIN_ANALYTICS: '/admin/analytics',
  ADMIN_SETTINGS: '/admin/settings',
} as const;