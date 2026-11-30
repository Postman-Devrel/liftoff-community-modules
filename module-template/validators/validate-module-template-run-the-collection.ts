import type { ValidatorFn } from "../types";

/**
 * Run the Collection
 * Manual validation — learner self-reports completion.
 */
export const validateModuleTemplateRunTheCollection: ValidatorFn = async (_apiKey, _context) => {
  return { success: true, message: "Self-verified by learner.", pointsAwarded: 10 };
};
