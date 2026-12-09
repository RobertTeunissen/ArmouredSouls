import path from 'node:path';
import type { InferenceSession } from 'onnxruntime-node';
import logger from '../../config/logger';
import type { ModerationAvailability, ModerationAvailabilityStatus, ModerationThresholds } from '../../shared/types';

/**
 * nsfwjs's MobileNetV2 model (nsfwjs 4.3.0), converted to ONNX. Same weights,
 * input and softmax output as the TensorFlow.js original; provenance and
 * verification in `app/backend/models/README.md`. Resolves from both
 * `src/services/moderation` and `dist/services/moderation`.
 */
export const MODERATION_MODEL_PATH = path.resolve(__dirname, '../../../models/nsfwjs-mobilenet-v2.onnx');

/** The model's input edge: 224×224 RGB, NHWC, values scaled to 0–1. */
const IMAGE_SIZE = 224;
const CHANNELS = 3;

/** Output order of the model's five softmax scores. */
const MODEL_CLASSES = ['drawing', 'hentai', 'neutral', 'porn', 'sexy'] as const;

type OnnxRuntime = typeof import('onnxruntime-node');

export interface ModerationResult {
  safe: boolean;
  robotLikely: boolean;
  scores: {
    neutral: number;
    drawing: number;
    hentai: number;
    porn: number;
    sexy: number;
  };
  robotLikenessScore: number;
  reason?: string;
}

/** A score at or above any of these blocks the upload (NSFW hard block). */
export const MODERATION_THRESHOLDS: Readonly<ModerationThresholds> = { porn: 0.3, hentai: 0.3, sexy: 0.5 };
/** drawing + neutral below this shows the "doesn't look like a robot" warning. */
export const ROBOT_LIKENESS_THRESHOLD = 0.6;

class ContentModerationService {
  private session: InferenceSession | null = null;
  private runtime: OnnxRuntime | null = null;
  private modelLoaded = false;
  private initializationPromise: Promise<void> | null = null;
  private status: ModerationAvailabilityStatus = 'starting';
  private changedAt = new Date().toISOString();

  private moderationThresholds: ModerationThresholds = { ...MODERATION_THRESHOLDS };

  private robotLikenessThreshold = ROBOT_LIKENESS_THRESHOLD;

  /**
   * Loads the model once for all concurrent callers. Failures remain observable so
   * startup and recovery code can log and retry them rather than treating a failed
   * load as a successful initialization.
   */
  async initialize(): Promise<void> {
    if (this.isReady()) return;
    if (this.initializationPromise) return this.initializationPromise;

    this.setStatus('starting');
    const pendingInitialization = this.loadModel();
    this.initializationPromise = pendingInitialization;
    void pendingInitialization.then(
      () => { this.initializationPromise = null; },
      () => { this.initializationPromise = null; },
    );
    return pendingInitialization;
  }

  /** Marks moderation unavailable when this deployment intentionally does not load it. */
  disable(): void {
    this.session = null;
    this.runtime = null;
    this.modelLoaded = false;
    this.setStatus('unavailable');
  }

  getAvailability(): ModerationAvailability {
    return { status: this.status, changedAt: this.changedAt };
  }

  private async loadModel(): Promise<void> {
    try {
      logger.info('Loading content moderation model (ONNX Runtime)...');
      // Load the native runtime only when moderation starts. A missing binding is
      // therefore handled by this fail-closed lifecycle instead of crashing every
      // route or test that imports the application.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const runtime = require('onnxruntime-node') as OnnxRuntime;
      // One thread: an upload check takes a few milliseconds, and the backend
      // shares its cores with the battle and cycle jobs.
      const session = await runtime.InferenceSession.create(MODERATION_MODEL_PATH, {
        intraOpNumThreads: 1,
        interOpNumThreads: 1,
      });
      // Warm-up run on a blank image: proves the model accepts the expected
      // input and returns five scores before the service reports ready.
      await this.runModel(runtime, session, new Uint8Array(IMAGE_SIZE * IMAGE_SIZE * CHANNELS));
      this.runtime = runtime;
      this.session = session;
      this.modelLoaded = true;
      this.setStatus('ready');
      logger.info('Content moderation model loaded successfully');
    } catch (error) {
      this.markUnavailable();
      logger.error('Failed to load content moderation model:', error);
      throw error;
    }
  }

  private markUnavailable(): void {
    this.session = null;
    this.runtime = null;
    this.modelLoaded = false;
    this.setStatus('unavailable');
  }

  private setStatus(status: ModerationAvailabilityStatus): void {
    this.status = status;
    this.changedAt = new Date().toISOString();
  }

  async classifyImage(buffer: Buffer): Promise<ModerationResult> {
    const { session, runtime } = this;
    if (!session || !runtime || !this.modelLoaded) {
      // Fail closed, unconditionally. `imageUploadHandlers.ts` turns
      // `moderation_unavailable` into a 503, so a stable with no working model cannot
      // upload rather than uploading unchecked.
      //
      // Spec #51: this had been inverted. The fail-closed branch sat behind
      // `process.env.CONTENT_MODERATION_STRICT === 'true'` and the default returned
      // `{ safe: true, robotLikely: true }`. That variable appears nowhere else in the
      // repository — not in `.env`, not in any `.env.*.example`, not in
      // `config/env.ts`, not in the workflows — so it was never set anywhere and the
      // fail-closed path, and with it the handler's 503, was unreachable in every
      // environment. Whenever the model failed to load, every image was waved through
      // unmoderated. `.kiro/steering/coding-standards.md` has described this service as
      // fail-closed throughout.
      return {
        safe: false,
        robotLikely: false,
        scores: { neutral: 0, drawing: 0, hentai: 0, porn: 0, sexy: 0 },
        robotLikenessScore: 0,
        reason: 'moderation_unavailable',
      };
    }

    try {
      // Decode to raw 224×224 RGB pixels with sharp (same preprocessing as before
      // the ONNX move, so scores and thresholds are unchanged).
      const sharp = (await import('sharp')).default;
      const { data, info } = await sharp(buffer)
        .resize(IMAGE_SIZE, IMAGE_SIZE)
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      if (info.width !== IMAGE_SIZE || info.height !== IMAGE_SIZE || info.channels !== CHANNELS) {
        throw new Error(`Unexpected decoded image shape ${info.width}x${info.height}x${info.channels}`);
      }

      const scores = await this.runModel(runtime, session, new Uint8Array(data));
      const safe = this.evaluateSafety(scores);
      const robotLikenessScore = scores.drawing + scores.neutral;
      const robotLikely = robotLikenessScore >= this.robotLikenessThreshold;

      const result: ModerationResult = {
        safe,
        robotLikely,
        scores,
        robotLikenessScore,
      };

      if (!safe) {
        result.reason = 'nsfw_content';
      } else if (!robotLikely) {
        result.reason = 'low_robot_likeness';
      }

      return result;
    } catch (error) {
      // A valid image has already passed magic-byte and dimension validation before
      // it reaches this service. A failure here means this process can no longer
      // reliably moderate uploads, so invalidate readiness and let recovery reload it.
      this.markUnavailable();
      logger.error('Error classifying image:', error);
      return {
        safe: false,
        robotLikely: false,
        scores: { neutral: 0, drawing: 0, hentai: 0, porn: 0, sexy: 0 },
        robotLikenessScore: 0,
        reason: 'moderation_unavailable',
      };
    }
  }

  isReady(): boolean {
    return this.status === 'ready' && this.modelLoaded && this.session !== null;
  }

  /**
   * Runs the model on 224×224×3 RGB bytes and returns the five class scores.
   * Pixels are scaled to 0–1 like nsfwjs did (`value / 255`). Throws when the
   * output is not five finite scores, so a broken model fails closed.
   */
  private async runModel(
    runtime: OnnxRuntime,
    session: InferenceSession,
    pixels: Uint8Array,
  ): Promise<ModerationResult['scores']> {
    const input = new Float32Array(pixels.length);
    for (let i = 0; i < pixels.length; i++) input[i] = pixels[i] / 255;

    const feeds = {
      [session.inputNames[0]]: new runtime.Tensor('float32', input, [1, IMAGE_SIZE, IMAGE_SIZE, CHANNELS]),
    };
    const outputs = await session.run(feeds);
    const output = outputs[session.outputNames[0]];
    const values = output?.data as ArrayLike<number> | undefined;
    if (!values || values.length !== MODEL_CLASSES.length) {
      throw new Error(`Moderation model returned ${values?.length ?? 0} scores, expected ${MODEL_CLASSES.length}`);
    }

    const scores: ModerationResult['scores'] = { neutral: 0, drawing: 0, hentai: 0, porn: 0, sexy: 0 };
    MODEL_CLASSES.forEach((className, index) => {
      const score = Number(values[index]);
      if (!Number.isFinite(score)) throw new Error(`Moderation model returned a non-finite ${className} score`);
      scores[className] = score;
    });
    return scores;
  }

  private evaluateSafety(scores: ModerationResult['scores']): boolean {
    if (scores.porn >= this.moderationThresholds.porn) return false;
    if (scores.hentai >= this.moderationThresholds.hentai) return false;
    if (scores.sexy >= this.moderationThresholds.sexy) return false;
    return true;
  }
}

export const contentModerationService = new ContentModerationService();
