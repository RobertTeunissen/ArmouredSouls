/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Unit tests for ContentModerationService
 * Validates: Requirements 3.1, 3.2, 3.4, 3.5, 4.1, 4.2
 */

type Scores = { neutral?: number; drawing?: number; hentai?: number; porn?: number; sexy?: number };

/** Model output for the given scores, in the model's class order. */
function makeOutput(scores: Scores): Record<string, { data: number[] }> {
  return {
    dense_3: {
      data: [scores.drawing ?? 0, scores.hentai ?? 0, scores.neutral ?? 0, scores.porn ?? 0, scores.sexy ?? 0],
    },
  };
}

// Shared mock references — reassigned per isolateModules call
let mockRun: jest.Mock;
let mockCreate: jest.Mock;
let tensorArgs: { type: string; data: Float32Array; dims: number[] }[];
let sharpOutput: { data: Buffer; info: { width: number; height: number; channels: number } };

/**
 * Creates a fresh, isolated ContentModerationService instance.
 * Each call gets its own module scope so the singleton doesn't leak between tests.
 */
async function createService(options?: {
  failLoad?: boolean;
  failNativeRuntime?: boolean;
  /** Output of the warm-up run made during initialization. */
  warmupOutput?: Record<string, { data: number[] }>;
  initialize?: boolean;
}) {
  mockRun = jest.fn().mockResolvedValue(makeOutput({ neutral: 1 }));
  if (options?.warmupOutput) mockRun.mockResolvedValueOnce(options.warmupOutput);
  mockCreate = jest.fn();
  tensorArgs = [];
  sharpOutput = {
    data: Buffer.alloc(224 * 224 * 3),
    info: { width: 224, height: 224, channels: 3 },
  };

  if (options?.failLoad) {
    mockCreate.mockRejectedValue(new Error('Model load failed'));
  } else {
    mockCreate.mockResolvedValue({ inputNames: ['input'], outputNames: ['dense_3'], run: mockRun });
  }

  let service: any;
  let initializationPromise: Promise<void> | undefined;

  jest.isolateModules(() => {
    if (options?.failNativeRuntime) {
      jest.doMock('onnxruntime-node', () => {
        throw new Error('Native ONNX runtime unavailable');
      });
    } else {
      jest.doMock('onnxruntime-node', () => ({
        InferenceSession: { create: mockCreate },
        Tensor: class {
          constructor(type: string, data: Float32Array, dims: number[]) {
            tensorArgs.push({ type, data, dims });
          }
        },
      }));
    }
    jest.doMock('sharp', () => {
      const mockSharp = () => ({
        resize: () => mockSharp(),
        removeAlpha: () => mockSharp(),
        raw: () => mockSharp(),
        toBuffer: jest.fn().mockImplementation(async () => sharpOutput),
      });
      return { __esModule: true, default: mockSharp };
    });
    jest.doMock('../../../config/logger', () => ({
      __esModule: true,
      default: {
        info: jest.fn(),
        error: jest.fn(),
        warn: jest.fn(),
        debug: jest.fn(),
      },
    }));

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../contentModerationService');
    service = mod.contentModerationService;
    if (options?.initialize !== false) {
      initializationPromise = service.initialize();
    }
  });

  if (initializationPromise) {
    if (options?.failLoad) {
      await expect(initializationPromise).rejects.toThrow('Model load failed');
    } else if (options?.failNativeRuntime) {
      await expect(initializationPromise).rejects.toThrow('Native ONNX runtime unavailable');
    } else if (options?.warmupOutput) {
      await expect(initializationPromise).rejects.toThrow(/scores, expected 5/);
    } else {
      await initializationPromise;
    }
  }
  return service;
}

describe('ContentModerationService', () => {
  describe('NSFW threshold logic', () => {
    it('should mark image as unsafe when porn score is exactly 0.3 (at threshold)', async () => {
      const service = await createService();
      mockRun.mockResolvedValue(makeOutput({ porn: 0.3, hentai: 0, sexy: 0, neutral: 0.5, drawing: 0.2 }));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(false);
      expect(result.reason).toBe('nsfw_content');
    });

    it('should mark image as safe when porn score is 0.29 (below threshold)', async () => {
      const service = await createService();
      mockRun.mockResolvedValue(makeOutput({ porn: 0.29, hentai: 0, sexy: 0, neutral: 0.5, drawing: 0.21 }));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(true);
    });

    it('should mark image as unsafe when hentai score is exactly 0.3 (at threshold)', async () => {
      const service = await createService();
      mockRun.mockResolvedValue(makeOutput({ porn: 0, hentai: 0.3, sexy: 0, neutral: 0.5, drawing: 0.2 }));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(false);
      expect(result.reason).toBe('nsfw_content');
    });

    it('should mark image as safe when hentai score is 0.29 (below threshold)', async () => {
      const service = await createService();
      mockRun.mockResolvedValue(makeOutput({ porn: 0, hentai: 0.29, sexy: 0, neutral: 0.5, drawing: 0.21 }));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(true);
    });

    it('should mark image as unsafe when sexy score is exactly 0.5 (at threshold)', async () => {
      const service = await createService();
      mockRun.mockResolvedValue(makeOutput({ porn: 0, hentai: 0, sexy: 0.5, neutral: 0.3, drawing: 0.2 }));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(false);
      expect(result.reason).toBe('nsfw_content');
    });

    it('should mark image as safe when sexy score is 0.49 (below threshold)', async () => {
      const service = await createService();
      mockRun.mockResolvedValue(makeOutput({ porn: 0, hentai: 0, sexy: 0.49, neutral: 0.3, drawing: 0.21 }));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(true);
    });

    it('should map the model output order to all five category scores', async () => {
      const service = await createService();
      // Model order: drawing, hentai, neutral, porn, sexy
      mockRun.mockResolvedValue({ dense_3: { data: [0.3, 0.05, 0.4, 0.1, 0.15] } });

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.scores).toEqual({
        drawing: 0.3,
        hentai: 0.05,
        neutral: 0.4,
        porn: 0.1,
        sexy: 0.15,
      });
    });
  });

  describe('robot-likeness threshold logic', () => {
    it('should flag robotLikely as false when drawing + neutral < 0.6', async () => {
      const service = await createService();
      // drawing (0.2) + neutral (0.3) = 0.5 < 0.6
      mockRun.mockResolvedValue(makeOutput({ porn: 0, hentai: 0, sexy: 0.1, neutral: 0.3, drawing: 0.2 }));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(true);
      expect(result.robotLikely).toBe(false);
      expect(result.robotLikenessScore).toBeCloseTo(0.5);
      expect(result.reason).toBe('low_robot_likeness');
    });

    it('should flag robotLikely as true when drawing + neutral >= 0.6', async () => {
      const service = await createService();
      // drawing (0.3) + neutral (0.3) = 0.6 >= 0.6
      mockRun.mockResolvedValue(makeOutput({ porn: 0, hentai: 0, sexy: 0.1, neutral: 0.3, drawing: 0.3 }));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(true);
      expect(result.robotLikely).toBe(true);
      expect(result.robotLikenessScore).toBeCloseTo(0.6);
      expect(result.reason).toBeUndefined();
    });

    it('should flag robotLikely as true when drawing + neutral is well above 0.6', async () => {
      const service = await createService();
      // drawing (0.5) + neutral (0.4) = 0.9
      mockRun.mockResolvedValue(makeOutput({ porn: 0, hentai: 0, sexy: 0.05, neutral: 0.4, drawing: 0.5 }));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(true);
      expect(result.robotLikely).toBe(true);
      expect(result.robotLikenessScore).toBeCloseTo(0.9);
    });

    it('should compute robotLikenessScore as drawing + neutral', async () => {
      const service = await createService();
      mockRun.mockResolvedValue(makeOutput({ porn: 0, hentai: 0, sexy: 0, neutral: 0.25, drawing: 0.15 }));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.robotLikenessScore).toBeCloseTo(0.4);
    });
  });

  describe('model unavailable (fail-closed)', () => {
    it('should load without the native runtime and fail closed when initialization cannot import it', async () => {
      const service = await createService({ failNativeRuntime: true });

      expect(service.getAvailability().status).toBe('unavailable');
      await expect(service.classifyImage(Buffer.from('test'))).resolves.toEqual(expect.objectContaining({
        safe: false,
        robotLikely: false,
        reason: 'moderation_unavailable',
      }));
    });

    it('should return safe: false with reason moderation_unavailable when model fails to load', async () => {
      const service = await createService({ failLoad: true });

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(false);
      expect(result.reason).toBe('moderation_unavailable');
      expect(result.robotLikely).toBe(false);
    });

    it('should not report ready when the warm-up run returns the wrong number of scores', async () => {
      const service = await createService({ warmupOutput: { dense_3: { data: [1, 0, 0] } } });

      expect(service.isReady()).toBe(false);
      expect(service.getAvailability().status).toBe('unavailable');
    });

    it('should report its lifecycle state for starting, ready, and failed initialization', async () => {
      const startingService = await createService({ initialize: false });
      expect(startingService.getAvailability()).toEqual({
        status: 'starting',
        changedAt: expect.any(String),
      });

      const readyService = await createService();
      expect(readyService.getAvailability()).toEqual({
        status: 'ready',
        changedAt: expect.any(String),
      });

      const unavailableService = await createService({ failLoad: true });
      expect(unavailableService.getAvailability()).toEqual({
        status: 'unavailable',
        changedAt: expect.any(String),
      });
    });

    it('should report isReady() as false when model fails to load', async () => {
      const service = await createService({ failLoad: true });

      expect(service.isReady()).toBe(false);
    });

    it('should fail closed after moderation is disabled', async () => {
      const service = await createService();

      service.disable();
      const result = await service.classifyImage(Buffer.from('test'));

      expect(service.isReady()).toBe(false);
      expect(service.getAvailability().status).toBe('unavailable');
      expect(result).toEqual(expect.objectContaining({
        safe: false,
        robotLikely: false,
        reason: 'moderation_unavailable',
      }));
    });

    it('should report isReady() as true when model loads successfully', async () => {
      const service = await createService();

      expect(service.isReady()).toBe(true);
    });
  });

  describe('model input and output', () => {
    it('should load the bundled ONNX model with a single inference thread', async () => {
      await createService();

      expect(mockCreate).toHaveBeenCalledWith(
        expect.stringMatching(/models[\\/]nsfwjs-mobilenet-v2\.onnx$/),
        { intraOpNumThreads: 1, interOpNumThreads: 1 },
      );
    });

    it('should feed a [1, 224, 224, 3] float32 tensor with pixels scaled to 0–1', async () => {
      const service = await createService();
      const pixels = Buffer.alloc(224 * 224 * 3);
      pixels[0] = 255;
      pixels[1] = 51;
      sharpOutput = { data: pixels, info: { width: 224, height: 224, channels: 3 } };
      mockRun.mockResolvedValue(makeOutput({ neutral: 1 }));

      await service.classifyImage(Buffer.from('test'));

      const input = tensorArgs.at(-1)!;
      expect(input.type).toBe('float32');
      expect(input.dims).toEqual([1, 224, 224, 3]);
      expect(input.data[0]).toBe(1);
      expect(input.data[1]).toBeCloseTo(0.2);
      expect(input.data[2]).toBe(0);
      expect(mockRun.mock.calls.at(-1)![0]).toEqual({ input: expect.anything() });
    });

    it('should fail closed when the image does not decode to 224×224 RGB', async () => {
      const service = await createService();
      sharpOutput = { data: Buffer.alloc(224 * 224), info: { width: 224, height: 224, channels: 1 } };

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result).toEqual(expect.objectContaining({ safe: false, reason: 'moderation_unavailable' }));
      expect(service.getAvailability().status).toBe('unavailable');
    });

    it('should fail closed when the model returns a non-finite score', async () => {
      const service = await createService();
      mockRun.mockResolvedValue({ dense_3: { data: [0.5, Number.NaN, 0.5, 0, 0] } });

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result).toEqual(expect.objectContaining({ safe: false, reason: 'moderation_unavailable' }));
      expect(service.isReady()).toBe(false);
    });

    it('should fail closed when inference throws', async () => {
      const service = await createService();
      mockRun.mockRejectedValue(new Error('Inference failed'));

      const result = await service.classifyImage(Buffer.from('test'));

      expect(result.safe).toBe(false);
      expect(result.reason).toBe('moderation_unavailable');
      expect(service.getAvailability().status).toBe('unavailable');
      expect(service.isReady()).toBe(false);
    });

    it('should recover readiness after a classification failure when the model reload succeeds', async () => {
      const service = await createService();
      mockRun.mockRejectedValueOnce(new Error('Inference failed'));

      await service.classifyImage(Buffer.from('test'));
      expect(service.getAvailability().status).toBe('unavailable');

      await service.initialize();
      expect(service.getAvailability().status).toBe('ready');
      expect(service.isReady()).toBe(true);
      expect(mockCreate).toHaveBeenCalledTimes(2);
    });
  });
});
