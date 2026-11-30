import type { ValidatorFn } from "../types";

/**
 * Create a Workspace
 * TODO: Implement validation logic.
 * Hint: A workspace named "<name> - My Module" exists and was created by the current user.
 */
export const validateModuleTemplateCreateAWorkspace: ValidatorFn = async (apiKey, context) => {
  // Example: call the Postman API to verify the step
  // const workspaces = await listWorkspaces(apiKey);
  // const found = workspaces.find(ws => ws.name.includes("..."));

  // On success, return the step's points and save anything later steps need:
  // return { success: true, message: "Found it!", pointsAwarded: 10, context: { myWorkspaceId: ws.id } };

  return {
    success: false,
    message: "Validator not yet implemented — replace this stub with real logic.",
    pointsAwarded: 0,
  };
};
