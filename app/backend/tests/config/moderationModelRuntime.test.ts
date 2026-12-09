/**
 * @jest-environment ./tests/environments/onnxRuntimeEnvironment.ts
 *
 * The image moderation model loads and runs on the real ONNX Runtime binding,
 * without mocks: guards the native package and the bundled model file.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { contentModerationService, MODERATION_MODEL_PATH } from '../../src/services/moderation/contentModerationService';

/** SHA-256 recorded in app/backend/models/README.md. */
const MODEL_SHA256 = 'b5aaed755bde14504ec63c4352765c0f824cf0d095f0f7d624a8037c5ecd941b';

describe('moderation model runtime', () => {
  it('ships the verified model file', () => {
    const hash = createHash('sha256').update(readFileSync(MODERATION_MODEL_PATH)).digest('hex');
    expect(hash).toBe(MODEL_SHA256);
  });

  it('loads the model and scores an image with five probabilities that sum to 1', async () => {
    await contentModerationService.initialize();
    expect(contentModerationService.isReady()).toBe(true);

    const image = await sharp({
      create: { width: 300, height: 200, channels: 3, background: { r: 128, g: 128, b: 128 } },
    }).png().toBuffer();
    const result = await contentModerationService.classifyImage(image);

    expect(result.reason).not.toBe('moderation_unavailable');
    const values = Object.values(result.scores);
    expect(values).toHaveLength(5);
    for (const value of values) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
    expect(values.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 4);
  });
});
