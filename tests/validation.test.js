// tests/validation.test.js
const { validate } = require('../utils/validation');

describe('Input Validation', () => {
  describe('brief schema', () => {
    test('should accept valid prompt', () => {
      const result = validate({ prompt: 'red sneaker' }, 'brief');
      expect(result.value).toBeDefined();
      expect(result.error).toBeUndefined();
    });

    test('should reject empty prompt', () => {
      const result = validate({ prompt: '' }, 'brief');
      expect(result.error).toBeDefined();
    });

    test('should reject oversized prompt', () => {
      const longPrompt = 'a'.repeat(2001);
      const result = validate({ prompt: longPrompt }, 'brief');
      expect(result.error).toBeDefined();
    });
  });

  describe('generate schema', () => {
    test('should accept valid structured prompt', () => {
      const result = validate({
        structured_prompt: '{"test": "data"}',
        seed: 1337
      }, 'generate');
      expect(result.value).toBeDefined();
      expect(result.error).toBeUndefined();
    });

    test('should accept object structured prompt', () => {
      const result = validate({
        structured_prompt: { test: 'data' },
        seed: 1337
      }, 'generate');
      expect(result.value).toBeDefined();
    });

    test('should reject invalid seed', () => {
      const result = validate({
        structured_prompt: '{}',
        seed: -1
      }, 'generate');
      expect(result.error).toBeDefined();
    });
  });

  describe('parameterPack schema', () => {
    test('should accept valid pack', () => {
      const result = validate({
        name: 'my_pack',
        data: { test: 'value' }
      }, 'parameterPack');
      expect(result.value).toBeDefined();
      expect(result.error).toBeUndefined();
    });

    test('should reject pack without name', () => {
      const result = validate({
        data: { test: 'value' }
      }, 'parameterPack');
      expect(result.error).toBeDefined();
    });
  });
});
