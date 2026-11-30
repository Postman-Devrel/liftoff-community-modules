import type { ValidatorFn } from "../types";

/**
 * Explore the Workspace
 * Manual validation — learner self-reports completion.
 */
export const validateModuleTemplateExploreTheWorkspace: ValidatorFn = async (_apiKey, _context) => {
  return { success: true, message: "Self-verified by learner.", pointsAwarded: 10 };
};
