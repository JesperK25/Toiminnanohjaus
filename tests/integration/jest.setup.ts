// `testTimeout` in a project config is ignored when Jest runs with `projects`,
// so the timeout is set here. Database webhooks and Realtime need a few seconds.
jest.setTimeout(45000);
