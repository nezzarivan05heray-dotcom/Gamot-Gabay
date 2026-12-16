// Mirrors the server's RBAC so the UI only shows permitted actions.
// The server remains the source of truth: every one of these is also enforced by middleware.
const MATRIX = {
  'medicine:write': ['admin'],
  'batch:edit': ['admin'],
  'stock:move': ['admin', 'staff'],
  'adjustment:request': ['admin', 'staff'],
  'adjustment:review': ['admin'],
  'supplier:write': ['admin'],
  'users:manage': ['admin'],
  'settings:write': ['admin'],
  'audit:view': ['admin', 'viewer'],
  'activity:all': ['admin'],
  'pos:checkout': ['admin', 'staff'],
  'alerts:refresh': ['admin'],
};

export const can = (user, permission) => Boolean(user && MATRIX[permission]?.includes(user.role));
