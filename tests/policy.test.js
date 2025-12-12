// tests/policy.test.js
const { applyLocks, applyPolicy, getAllProfiles } = require('../policy');

describe('Policy Engine', () => {
  describe('applyLocks', () => {
    test('should apply camera angle lock', () => {
      const obj = {
        photographic_characteristics: { camera_angle: 'eye-level' }
      };
      const result = applyLocks(obj, { camera_angle: 'top-down' });
      expect(result.photographic_characteristics.camera_angle).toBe('top-down');
    });

    test('should apply focal length lock', () => {
      const obj = {
        photographic_characteristics: { lens_focal_length: '50mm' }
      };
      const result = applyLocks(obj, { lens_focal_length: '85mm' });
      expect(result.photographic_characteristics.lens_focal_length).toBe('85mm');
    });

    test('should handle missing paths', () => {
      const obj = { some: 'object' };
      const result = applyLocks(obj, { camera_angle: 'top-down' });
      expect(result.photographic_characteristics.camera_angle).toBe('top-down');
    });
  });

  describe('applyPolicy', () => {
    test('should correct invalid lens with default', () => {
      const obj = {
        photographic_characteristics: { lens_focal_length: 'invalid' }
      };
      const result = applyPolicy(obj, 'ecommerce');
      expect(result.photographic_characteristics.lens_focal_length).toBe('85mm');
      expect(result._policy_note.length).toBeGreaterThan(0);
    });

    test('should correct invalid angle with default', () => {
      const obj = {
        photographic_characteristics: { camera_angle: 'invalid' }
      };
      const result = applyPolicy(obj, 'ecommerce');
      expect(result.photographic_characteristics.camera_angle).toBe('top-down');
    });

    test('should return policy note array', () => {
      const obj = { photographic_characteristics: {} };
      const result = applyPolicy(obj, 'ecommerce');
      expect(Array.isArray(result._policy_note)).toBe(true);
    });
  });

  describe('getAllProfiles', () => {
    test('should return array of profile names', () => {
      const profiles = getAllProfiles();
      expect(Array.isArray(profiles)).toBe(true);
      expect(profiles.length).toBeGreaterThan(0);
      expect(profiles).toContain('luxury_brand');
      expect(profiles).toContain('ecommerce');
      expect(profiles).toContain('family_friendly');
      expect(profiles).toContain('minimal');
    });
  });
});
