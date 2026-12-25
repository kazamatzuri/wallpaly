import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import prisma from '../lib/prisma';

export const voteOnWallpaper = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id: wallpaperId } = req.params;
    const { voteType } = req.body ?? {}; // 1 for upvote, -1 for downvote, 0 to remove vote

    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const userId = req.user.id;

    if (![1, -1, 0].includes(voteType)) {
      return res.status(400).json({ error: 'Invalid vote type. Use 1 for upvote, -1 for downvote, 0 to remove' });
    }

    const updatedWallpaper = await prisma.$transaction(async (tx) => {
      // Lock the wallpaper row so parallel votes run one after the other
      const locked = await tx.$queryRaw<unknown[]>`SELECT id FROM wallpapers WHERE id = ${wallpaperId} FOR UPDATE`;
      if (locked.length === 0) return null;

      const voteKey = { userId_wallpaperId: { userId, wallpaperId } };
      const existingVote = await tx.vote.findUnique({ where: voteKey });

      if (voteType !== 0) {
        await tx.vote.upsert({
          where: voteKey,
          create: { userId, wallpaperId, voteType },
          update: { voteType }
        });
      } else if (existingVote) {
        await tx.vote.delete({ where: voteKey });
      }

      return tx.wallpaper.update({
        where: { id: wallpaperId },
        data: {
          voteScore: { increment: voteType - (existingVote?.voteType ?? 0) },
          voteCount: { increment: (voteType !== 0 ? 1 : 0) - (existingVote ? 1 : 0) }
        },
        select: { voteScore: true, voteCount: true }
      });
    });

    if (!updatedWallpaper) {
      return res.status(404).json({ error: 'Wallpaper not found' });
    }

    res.json({
      voteScore: updatedWallpaper.voteScore,
      voteCount: updatedWallpaper.voteCount,
      userVote: voteType === 0 ? null : voteType
    });
  } catch (error) {
    console.error('Vote error:', error);
    res.status(500).json({ error: 'Failed to process vote' });
  }
};

export const getWallpaperVotes = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id: wallpaperId } = req.params;

    const wallpaper = await prisma.wallpaper.findUnique({
      where: { id: wallpaperId },
      select: {
        voteScore: true,
        voteCount: true,
        votes: req.user ? {
          where: { userId: req.user.id },
          select: { voteType: true }
        } : false
      }
    });

    if (!wallpaper) {
      return res.status(404).json({ error: 'Wallpaper not found' });
    }

    res.json({
      voteScore: wallpaper.voteScore,
      voteCount: wallpaper.voteCount,
      userVote: wallpaper.votes && wallpaper.votes.length > 0 ? wallpaper.votes[0].voteType : null
    });
  } catch (error) {
    console.error('Get votes error:', error);
    res.status(500).json({ error: 'Failed to fetch votes' });
  }
};