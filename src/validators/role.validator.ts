import { z } from 'zod';

export const createRoleSchema = z.object({
  name: z.string().min(1, 'Name is required').max(50).trim().toLowerCase(),
  displayName: z.string().min(1, 'Display name is required').max(100).trim(),
  description: z.string().min(1, 'Description is required').max(500).trim(),
  permissions: z.array(z.string()).min(0),
});

export const updateRoleSchema = z.object({
  displayName: z.string().min(1).max(100).trim().optional(),
  description: z.string().min(1).max(500).trim().optional(),
  permissions: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});

export const roleIdSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid role ID'),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;