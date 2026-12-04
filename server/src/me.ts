import type { Express, RequestHandler } from 'express';
import { z } from 'zod';
import type { AccountService } from './accounts.js';
import { currentUser } from './auth.js';
import { route } from './http.js';
import { settingsPatchSchema, type SettingsService } from './settings.js';
import { emailSchema, passwordSchema } from './account-input.js';
import type { RegistrationService } from './registration.js';

export function configureMe(
  app: Express,
  required: RequestHandler,
  accounts: AccountService,
  settings: SettingsService,
  registration: RegistrationService,
  allowUnverifiedRegistration = false,
) {
  app.get(
    '/api/me/settings',
    required,
    route(async (req, res) => res.json(await settings.get(currentUser(req).id))),
  );
  app.patch(
    '/api/me/settings',
    required,
    route(async (req, res) =>
      res.json(await settings.update(currentUser(req).id, settingsPatchSchema.parse(req.body))),
    ),
  );
  app.patch(
    '/api/me/profile',
    required,
    route(async (req, res) => {
      const input = z
        .object({
          username: z.string().optional(),
          bio: z.string().trim().max(300).optional(),
          philosophy: z.string().trim().max(30).optional(),
          gender: z.enum(['male', 'female']).nullable().optional(),
          interests: z
            .array(
              z
                .string()
                .trim()
                .min(1)
                .max(30)
                .regex(/^\S+(?:\s+\S+)?$/u, 'В интересе допускается до двух слов.'),
            )
            .max(5)
            .refine(
              (items) =>
                new Set(items.map((item) => item.toLocaleLowerCase('ru').normalize('NFC'))).size ===
                items.length,
              'Интересы не должны повторяться.',
            )
            .optional(),
        })
        .strict()
        .refine((value) => Object.values(value).some((item) => item !== undefined))
        .parse(req.body);
      res.json(await accounts.updateProfile(currentUser(req).id, input));
    }),
  );
  app.post(
    '/api/me/email',
    required,
    route(async (req, res) => {
      const input = z.object({ email: emailSchema, password: passwordSchema }).strict().parse(req.body);
      if (allowUnverifiedRegistration)
        res.json(await accounts.bindEmail(currentUser(req).id, input.email, input.password));
      else
        res
          .status(202)
          .json(await registration.startBinding(currentUser(req).id, input.email, input.password));
    }),
  );
  app.post(
    '/api/me/email/verify',
    required,
    route(async (req, res) => {
      const input = z
        .object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) })
        .strict()
        .parse(req.body);
      res.json(await registration.verify(input.challengeId, input.code, currentUser(req).id));
    }),
  );
}
