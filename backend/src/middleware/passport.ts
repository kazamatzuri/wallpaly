import passport from 'passport';
import { Strategy as GitHubStrategy } from 'passport-github2';
import prisma from '../lib/prisma';

export const upsertGithubUser = (profile: any) => {
  const githubId = Number(profile.id); // passport-github2 returns the id as a string
  const data = {
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.photos?.[0]?.value
  };

  return prisma.$transaction(async (tx) => {
    // GitHub names can be reused after a rename, so free the name from its old holder.
    // "_" is not allowed in GitHub names, so the placeholder can never clash.
    const holder = await tx.user.findUnique({ where: { username: data.username } });
    if (holder && holder.githubId !== githubId) {
      await tx.user.update({ where: { id: holder.id }, data: { username: `renamed_${holder.id}` } });
    }

    return tx.user.upsert({
      where: { githubId },
      create: { githubId, ...data },
      update: data
    });
  });
};

passport.use(new GitHubStrategy({
  clientID: process.env.GITHUB_CLIENT_ID!,
  clientSecret: process.env.GITHUB_CLIENT_SECRET!,
  callbackURL: "/api/auth/github/callback"
},
async (accessToken: string, refreshToken: string, profile: any, done: Function) => {
  try {
    return done(null, await upsertGithubUser(profile));
  } catch (error) {
    return done(error, null);
  }
}));

export default passport;
