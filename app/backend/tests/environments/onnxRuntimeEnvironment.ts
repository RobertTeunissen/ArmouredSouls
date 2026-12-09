/**
 * Jest environment for suites that run the real `onnxruntime-node` binding.
 *
 * Jest gives each suite its own VM context with its own typed-array
 * constructors. The native binding returns output arrays from the main
 * context, which onnxruntime-common then rejects with `instanceof
 * Float32Array`. Sharing the main context's typed arrays removes that
 * mismatch; nothing else about the node environment changes.
 */
import { TestEnvironment } from 'jest-environment-node';

const TYPED_ARRAYS = [
  'ArrayBuffer',
  'Int8Array',
  'Uint8Array',
  'Uint8ClampedArray',
  'Int16Array',
  'Uint16Array',
  'Int32Array',
  'Uint32Array',
  'Float32Array',
  'Float64Array',
  'BigInt64Array',
  'BigUint64Array',
] as const;

export default class OnnxRuntimeEnvironment extends TestEnvironment {
  constructor(...args: ConstructorParameters<typeof TestEnvironment>) {
    super(...args);
    const sandbox = this.global as unknown as Record<string, unknown>;
    const host = globalThis as unknown as Record<string, unknown>;
    for (const name of TYPED_ARRAYS) {
      sandbox[name] = host[name];
    }
  }
}
