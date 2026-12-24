class RequireVerifiedSiteAdministrator {
  constructor({getUser, isSiteAdmin}) {
    Object.assign(this, {getUser, isSiteAdmin});
  }

  async execute(uid) {
    if (!uid) throw Object.assign(new Error("Sign in with a verified administrator account."), {code: "unauthenticated"});
    const user = await this.getUser(uid);
    if (user.disabled || !user.emailVerified || !user.email || !await this.isSiteAdmin(user.email)) {
      throw Object.assign(new Error("A verified site administrator is required."), {code: "permission-denied"});
    }
    return {uid: user.uid, assertAccess() {}};
  }
}

module.exports = {RequireVerifiedSiteAdministrator};
