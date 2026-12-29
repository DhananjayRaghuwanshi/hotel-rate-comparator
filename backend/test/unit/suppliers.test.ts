import express from 'express';
import request from 'supertest';
import { suppliersRouter } from '../../src/suppliers/router';
import { hotel } from '../fixtures';

const app = express().use(
  suppliersRouter({
    normal: {
      A: { kind: 'respond', hotels: [hotel(100)] },
      B: { kind: 'respond', hotels: [hotel(90)] },
    },
    slow: {
      A: { kind: 'respond', hotels: [hotel(100)], delayMs: 150 },
      B: { kind: 'hang' },
    },
    broken: {
      A: { kind: 'error', status: 500 },
      B: { kind: 'error', status: 503 },
    },
    flaky: {
      A: { kind: 'flaky', failures: 2, hotels: [hotel(100)] },
      B: { kind: 'respond', hotels: [] },
    },
  }),
);

describe('mock supplier APIs', () => {
  it('serves each supplier on its own endpoint', async () => {
    const a = await request(app).get('/supplierA/hotels').query({ city: 'Normal' });
    const b = await request(app).get('/supplierB/hotels').query({ city: 'Normal' });

    expect(a.body).toEqual([hotel(100)]);
    expect(b.body).toEqual([hotel(90)]);
  });

  it('delays a slow response', async () => {
    const startedAt = Date.now();
    await request(app).get('/supplierA/hotels').query({ city: 'slow' }).expect(200);

    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(140);
  });

  it('never answers when it hangs', async () => {
    await expect(
      request(app).get('/supplierB/hotels').query({ city: 'slow' }).timeout(200),
    ).rejects.toMatchObject({ timeout: 200 });
  });

  it('returns server errors', async () => {
    await request(app).get('/supplierA/hotels').query({ city: 'broken' }).expect(500);
    await request(app).get('/supplierB/hotels').query({ city: 'broken' }).expect(503);
  });

  it('counts flaky failures for each search separately', async () => {
    const statusFor = async (requestId: string) => {
      const response = await request(app)
        .get('/supplierA/hotels')
        .query({ city: 'flaky' })
        .set('x-request-id', requestId);
      return response.status;
    };

    expect(await statusFor('one')).toBe(500);
    expect(await statusFor('two')).toBe(500);
    expect(await statusFor('one')).toBe(500);
    expect(await statusFor('one')).toBe(200);
    expect(await statusFor('two')).toBe(500);
  });

  it('returns an empty list for a city it does not know', async () => {
    const response = await request(app).get('/supplierA/hotels').query({ city: 'Atlantis' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('rejects a request without a city', async () => {
    await request(app).get('/supplierA/hotels').expect(400);
  });
});
