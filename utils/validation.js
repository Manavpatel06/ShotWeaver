// utils/validation.js
// Input validation schemas

const Joi = require('joi');

const schemas = {
  brief: Joi.object({
    prompt: Joi.string().max(2000).required(),
    structured_prompt: Joi.any().optional()
  }),

  generate: Joi.object({
    structured_prompt: Joi.alternatives().try(
      Joi.string().max(10000),
      Joi.object()
    ).required(),
    seed: Joi.number().integer().min(0).max(2147483647).optional(),
    locks: Joi.object({
      camera_angle: Joi.string().optional(),
      lens_focal_length: Joi.string().optional(),
      color_palette: Joi.string().optional()
    }).optional(),
    applyPolicy: Joi.boolean().optional(),
    policyProfile: Joi.string().optional()
  }),

  parameterPack: Joi.object({
    id: Joi.string().optional(),
    name: Joi.string().max(100).required(),
    description: Joi.string().max(500).optional(),
    data: Joi.object().required(),
    tags: Joi.array().items(Joi.string()).optional()
  })
};

function validate(data, schemaName) {
  const schema = schemas[schemaName];
  if (!schema) return { error: `Unknown schema: ${schemaName}` };
  const { error, value } = schema.validate(data, { abortEarly: false });
  if (error) {
    return {
      error: error.details.map(d => `${d.path.join('.')}: ${d.message}`).join('; ')
    };
  }
  return { value };
}

module.exports = { validate, schemas };
