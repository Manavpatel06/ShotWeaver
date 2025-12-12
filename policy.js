// policy.js
// Comprehensive lock + policy logic with templates and profiles

const ALLOWED_LENSES = ['35mm', '50mm', '85mm', '105mm', '24mm', '28mm'];
const ALLOWED_ANGLES = ['top-down', 'eye-level', 'low-angle', 'high-angle', 'oblique', 'three-quarter'];
const ALLOWED_ASPECT_RATIOS = ['1:1', '16:9', '4:3', '3:2', '9:16'];

const DEFAULTS = {
  camera_angle: 'top-down',
  lens_focal_length: '85mm',
  aspect_ratio: '1:1'
};

// Policy templates/profiles
const POLICY_PROFILES = {
  luxury_brand: {
    allowed_lenses: ['85mm', '105mm'],
    allowed_angles: ['top-down', 'eye-level', 'three-quarter'],
    required_depth: 'deep_focus',
    allowed_aspect_ratios: ['1:1', '16:9']
  },
  ecommerce: {
    allowed_lenses: ['35mm', '50mm', '85mm'],
    allowed_angles: ['top-down', 'eye-level'],
    required_aspect_ratios: ['1:1', '4:3']
  },
  family_friendly: {
    blocked_keywords: ['dark', 'moody', 'dangerous'],
    allowed_moods: ['bright', 'clean', 'safe', 'friendly']
  },
  minimal: {
    allowed_lenses: ['50mm', '85mm'],
    allowed_angles: ['top-down'],
    required_style: 'minimal'
  }
};

function get(obj, pathArr) {
  return pathArr.reduce((o, k) => (o && k in o ? o[k] : undefined), obj);
}

function set(obj, pathArr, value) {
  let o = obj;
  const p = [...pathArr];
  while (p.length > 1) {
    const k = p.shift();
    if (!(k in o) || typeof o[k] !== 'object') o[k] = {};
    o = o[k];
  }
  o[p[0]] = value;
  return obj;
}

const CAMERA_PATHS = [
  ['photographic_characteristics', 'camera_angle'],
  ['camera', 'angle']
];

const FOCAL_PATHS = [
  ['photographic_characteristics', 'lens_focal_length'],
  ['camera', 'lens_focal_length'],
  ['cameraSettings', 'focalLength']
];

const PALETTE_PATHS = [
  ['aesthetics', 'color_palette'],
  ['aesthetics', 'color_scheme'],
  ['style', 'palette']
];

const ASPECT_PATHS = [
  ['photographic_characteristics', 'aspect_ratio'],
  ['composition', 'aspect_ratio'],
  ['frame', 'aspect_ratio']
];

function setFirst(obj, paths, value) {
  for (const p of paths) {
    const existing = get(obj, p);
    if (existing !== undefined) return set(obj, p, value);
  }
  return set(obj, paths[0], value);
}

function applyLocks(structuredObj, locks = {}) {
  const sp = JSON.parse(JSON.stringify(structuredObj || {}));
  if (locks.camera_angle) setFirst(sp, CAMERA_PATHS, locks.camera_angle);
  if (locks.lens_focal_length) setFirst(sp, FOCAL_PATHS, locks.lens_focal_length);
  if (locks.color_palette) setFirst(sp, PALETTE_PATHS, locks.color_palette);
  if (locks.aspect_ratio) setFirst(sp, ASPECT_PATHS, locks.aspect_ratio);
  return sp;
}

function applyPolicy(structuredObj, profileName = 'ecommerce') {
  const sp = JSON.parse(JSON.stringify(structuredObj || {}));
  sp._policy_note = sp._policy_note || [];
  const profile = POLICY_PROFILES[profileName] || POLICY_PROFILES.ecommerce;

  // Lens policy
  let lens = get(sp, FOCAL_PATHS[0]) || get(sp, FOCAL_PATHS[1]) || get(sp, FOCAL_PATHS[2]);
  const allowedLenses = profile.allowed_lenses || ALLOWED_LENSES;
  if (!allowedLenses.includes(String(lens))) {
    setFirst(sp, FOCAL_PATHS, DEFAULTS.lens_focal_length);
    sp._policy_note.push(`lens_focal_length corrected to ${DEFAULTS.lens_focal_length} (policy: ${profileName})`);
  }

  // Camera angle policy
  let angle = get(sp, CAMERA_PATHS[0]) || get(sp, CAMERA_PATHS[1]);
  const allowedAngles = profile.allowed_angles || ALLOWED_ANGLES;
  if (!allowedAngles.includes(String(angle))) {
    setFirst(sp, CAMERA_PATHS, DEFAULTS.camera_angle);
    sp._policy_note.push(`camera_angle corrected to ${DEFAULTS.camera_angle} (policy: ${profileName})`);
  }

  // Aspect ratio policy
  if (profile.required_aspect_ratios) {
    let ratio = get(sp, ASPECT_PATHS[0]) || get(sp, ASPECT_PATHS[1]);
    if (!profile.required_aspect_ratios.includes(String(ratio))) {
      setFirst(sp, ASPECT_PATHS, profile.required_aspect_ratios[0]);
      sp._policy_note.push(`aspect_ratio set to ${profile.required_aspect_ratios[0]} (policy: ${profileName})`);
    }
  }

  // Blocked keywords check (for family_friendly)
  if (profile.blocked_keywords) {
    const prompt = JSON.stringify(sp).toLowerCase();
    const blocked = profile.blocked_keywords.filter(kw => prompt.includes(kw.toLowerCase()));
    if (blocked.length > 0) {
      sp._policy_note.push(`⚠️ Blocked keywords detected: ${blocked.join(', ')}`);
    }
  }

  return sp;
}

function getPolicyProfile(name) {
  return POLICY_PROFILES[name] || null;
}

function getAllProfiles() {
  return Object.keys(POLICY_PROFILES);
}

module.exports = { 
  applyLocks, 
  applyPolicy, 
  getPolicyProfile, 
  getAllProfiles,
  POLICY_PROFILES,
  DEFAULTS
};
