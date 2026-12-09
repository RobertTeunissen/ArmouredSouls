# Models

## `nsfwjs-mobilenet-v2.onnx`

The image moderation model used by `src/services/moderation/contentModerationService.ts`
and run with `onnxruntime-node`.

| | |
|---|---|
| Source | `MobileNetV2` model bundled in [nsfwjs](https://github.com/infinitered/nsfwjs) 4.3.0 (MIT), the model the backend used through nsfwjs + `@tensorflow/tfjs-node` until December 2026 |
| Input | `input`: float32 `[N, 224, 224, 3]`, RGB, NHWC, pixel values divided by 255 |
| Output | `dense_3`: float32 `[N, 5]` softmax scores in the order drawing, hentai, neutral, porn, sexy |
| Opset | 17 (tf2onnx 1.16.1, TensorFlow 2.15.1) |
| Size | 10,308,092 bytes (float32 weights) |
| SHA-256 | `b5aaed755bde14504ec63c4352765c0f824cf0d095f0f7d624a8037c5ecd941b` |

### How it was converted

1. Read `dist/models/mobilenet_v2/model.min.js` (Keras 2.2.4 layers topology) and
   `group1-shard1of1.min.js` (base64 weights) from the nsfwjs 4.3.0 package.
2. Rebuilt the Keras model with `tf.keras.models.model_from_json` and assigned all 266
   weights. The weights are uint8-quantized; each was dequantized the way TensorFlow.js
   does (`min + scale * q`) to float32.
3. Converted with `tf2onnx.convert.from_keras(model, input_signature=(TensorSpec((None, 224, 224, 3), float32, name="input"),), opset=17)`.

### Verification (December 2026)

The same images were scored by nsfwjs on TensorFlow.js and by this file on
`onnxruntime-node` 1.31.1, using the service's preprocessing (sharp resize to 224×224,
alpha removed):

- All 23 robot images uploaded on ACC plus 4 synthetic images (skin tone, grey, noise,
  gradient): the same top class for all 27, and a largest score difference of 4.1e-6.
- Inference takes about 6 ms per image (p50 over 50 runs) on the single thread the
  service uses, on an Apple M-series laptop.

Rerun this comparison before replacing the file, and keep `MODERATION_THRESHOLDS`
unchanged only if scores still match.
