import type { ValidatorFn } from "../types";

/**
 * Build the Collection
 * TODO: Implement validation logic.
 * Hint: A collection named "My First Collection" exists in the workspace with a GET request to postman-echo.com.
 */
export const validateModuleTemplateBuildTheCollection: ValidatorFn = async (apiKey, context) => {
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
