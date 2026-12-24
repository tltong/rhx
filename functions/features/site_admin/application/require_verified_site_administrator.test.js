const assert = require("node:assert/strict");
const {test} = require("node:test");
const {RequireVerifiedSiteAdministrator} = require("./require_verified_site_administrator");

test("only a verified, enabled site administrator can use administrative MCQ generation", async () => {
  const user = {uid: "admin", email: "admin@example.test", emailVerified: true};
  let allowed = true;
  const check = new RequireVerifiedSiteAdministrator({getUser: async () => user, isSiteAdmin: async () => allowed});
  await assert.rejects(() => check.execute(), {code: "unauthenticated"});
  assert.equal((await check.execute(user.uid)).uid, user.uid);
  for (const changes of [{disabled: true}, {emailVerified: false}, {email: ""}]) {
    const denied = new RequireVerifiedSiteAdministrator({
      getUser: async () => ({...user, ...changes}), isSiteAdmin: async () => true,
    });
    await assert.rejects(() => denied.execute(user.uid), {code: "permission-denied"});
  }
  allowed = false;
  await assert.rejects(() => check.execute(user.uid), {code: "permission-denied"});
});
