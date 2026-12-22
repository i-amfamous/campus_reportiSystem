import type { Router } from 'express';
import { visitTrackSchema } from '@campus-resolve/shared';
import { createRouter } from '../lib/router';
import { validate } from '../middleware/validate';
import { createRateLimiter } from '../middleware/rateLimit';
import { requestMeta } from '../lib/request';
import * as visitorService from '../modules/visitors/visitor.service';

export const visitsRouter: Router = createRouter();

/**
 * Public page-view beacon. The web client calls it on navigation; the address
 * and user agent come from the request itself, never from the body.
 */
const visitRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 120,
  message: 'Too many page views recorded. Slow down.',
});

visitsRouter.post(
  '/',
  visitRateLimiter,
  validate(visitTrackSchema),
  async (req, res) => {
    const meta = requestMeta(req);
    // Set by a reverse proxy in front of the API, when one is used.
    const country =
      req.get('cf-ipcountry') ??
      req.get('x-vercel-ip-country') ??
      req.get('x-country-code') ??
      undefined;

    const result = await visitorService.recordVisit({
      visitorId: req.body.visitorId,
      path: req.body.path,
      referrer: req.body.referrer,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      country,
    });

    // The beacon is fire-and-forget: 202 means "understood, handled".
    res.status(202).json({ recorded: result.recorded });
  },
);
