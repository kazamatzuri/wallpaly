import { Response } from 'express';
import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { AuthenticatedRequest } from '../middleware/auth';
import prisma from '../lib/prisma';
import { UPLOAD_DIR } from '../lib/uploads';
import { getPagination } from '../lib/pagination';

const MAX_TITLE_LENGTH = 255;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_TAG_LENGTH = 50;
const MAX_TAGS = 10;
const NUMBER_PARAMS = ['version', 'lineNumber', 'width', 'height', 'seed', 'anchorpoints', 'jitterX', 'jitterY', 'colorspread', 'initialAmplitude'];

// Keeps only the settings that describe the drawing, so clients cannot store arbitrary data
const parseGenerationParams = (input: any): Record<string, any> | null => {
  const raw = typeof input === 'string' ? JSON.parse(input) : input;
  const params: Record<string, any> = {};

  for (const key of NUMBER_PARAMS) {
    if (!Number.isFinite(raw?.[key])) return null;
    params[key] = raw[key];
  }
  for (const key of ['wipeOnRender', 'randomColor']) {
    if (typeof raw[key] === 'boolean') params[key] = raw[key];
  }
  for (const key of ['color', 'invcolor']) {
    const { r, g, b } = raw[key] ?? {};
    if ([r, g, b].every(Number.isFinite)) params[key] = { r, g, b };
  }
  return params;
};

export const saveGeneratedWallpaper = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { title, description, imageDataUrl, generationParams, tags } = req.body;

    if (!imageDataUrl || !generationParams) {
      return res.status(400).json({ error: 'Image data and generation parameters are required' });
    }

    // Validate string lengths
    if (title && title.length > MAX_TITLE_LENGTH) {
      return res.status(400).json({ error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer` });
    }
    if (description && description.length > MAX_DESCRIPTION_LENGTH) {
      return res.status(400).json({ error: `Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer` });
    }

    // Validate tags
    if (tags) {
      const tagList = Array.isArray(tags) ? tags : JSON.parse(tags);
      if (tagList.length > MAX_TAGS) {
        return res.status(400).json({ error: `Maximum ${MAX_TAGS} tags allowed` });
      }
      for (const tag of tagList) {
        if (typeof tag !== 'string' || tag.length > MAX_TAG_LENGTH) {
          return res.status(400).json({ error: `Each tag must be a string of ${MAX_TAG_LENGTH} characters or fewer` });
        }
      }
    }

    // Validate that this is a data URL from our generator
    if (typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
      return res.status(400).json({ error: 'Invalid image data format' });
    }

    const params = parseGenerationParams(generationParams);
    if (!params) {
      return res.status(400).json({ error: `Generation parameters must be numbers: ${NUMBER_PARAMS.join(', ')}` });
    }

    // Convert data URL to buffer
    const base64Data = imageDataUrl.replace(/^data:image\/\w+;base64,/, '');
    const imageBuffer = Buffer.from(base64Data, 'base64');

    // Check dimensions before decoding or writing anything; unreadable images fail here too
    const metadata = await sharp(imageBuffer).metadata().catch(() => null);
    if (!metadata || metadata.width !== params.width || metadata.height !== params.height) {
      return res.status(400).json({ error: 'Image dimensions do not match generation parameters' });
    }

    // Process and optimize image with UUID filename
    const fileName = `${crypto.randomUUID()}.webp`;
    const filePath = path.join(UPLOAD_DIR, fileName);

    const processedBuffer = await sharp(imageBuffer)
      .webp({ quality: 85 })
      .toBuffer();

    await fs.writeFile(filePath, processedBuffer);

    // Save to database
    const wallpaper = await prisma.wallpaper.create({
      data: {
        title: title?.trim() || null,
        description: description?.trim() || null,
        creatorId: req.user.id,
        imageUrl: `/uploads/${fileName}`,
        generationParams: params,
        width: params.width,
        height: params.height,
        fileSize: processedBuffer.length,
        tags: tags ? (Array.isArray(tags) ? tags.map((t: string) => t.trim()) : JSON.parse(tags)) : []
      },
      include: {
        creator: {
          select: {
            username: true,
            displayName: true,
            avatarUrl: true
          }
        }
      }
    }).catch(async (error) => {
      await fs.unlink(filePath).catch(() => {}); // no row points to this file
      throw error;
    });

    res.status(201).json(wallpaper);
  } catch (error) {
    console.error('Save wallpaper error:', error);
    res.status(500).json({ error: 'Failed to save wallpaper' });
  }
};

export const getWallpapers = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      sort = 'recent',
      tags,
      search,
      resolution
    } = req.query;

    const { page, limit, skip } = getPagination(req.query);

    // createdAt and id break ties, so items do not repeat or vanish between pages
    const orderBy: any[] = [{ createdAt: 'desc' }, { id: 'desc' }];
    if (sort === 'trending') {
      orderBy.unshift({ voteScore: 'desc' });
    }

    const where: any = {};

    if (tags) {
      where.tags = { hasEvery: Array.isArray(tags) ? tags : [tags] };
    }

    if (search) {
      const searchStr = String(search).slice(0, 200); // Cap search length
      where.OR = [
        { title: { contains: searchStr, mode: 'insensitive' } },
        { description: { contains: searchStr, mode: 'insensitive' } }
      ];
    }

    if (resolution) {
      const [width, height] = (resolution as string).split('x').map(Number);
      if (width && height) {
        where.width = width;
        where.height = height;
      }
    }

    const [wallpapers, total] = await Promise.all([
      prisma.wallpaper.findMany({
        where,
        include: {
          creator: {
            select: {
              username: true,
              displayName: true,
              avatarUrl: true
            }
          },
          votes: req.user ? {
            where: { userId: req.user.id },
            select: { voteType: true }
          } : false,
          _count: {
            select: { comments: true }
          }
        },
        orderBy,
        skip,
        take: limit
      }),
      prisma.wallpaper.count({ where })
    ]);

    res.json({
      data: wallpapers,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    });
  } catch (error) {
    console.error('Get wallpapers error:', error);
    res.status(500).json({ error: 'Failed to fetch wallpapers' });
  }
};

export const getWallpaper = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;

    const wallpaper = await prisma.wallpaper.findUnique({
      where: { id },
      include: {
        creator: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true
          }
        },
        votes: req.user ? {
          where: { userId: req.user.id },
          select: { voteType: true }
        } : false,
        comments: {
          include: {
            author: {
              select: {
                username: true,
                displayName: true,
                avatarUrl: true
              }
            }
          },
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    if (!wallpaper) {
      return res.status(404).json({ error: 'Wallpaper not found' });
    }

    // Increment view count only on detail view
    await prisma.wallpaper.update({
      where: { id },
      data: { viewCount: { increment: 1 } }
    });

    res.json(wallpaper);
  } catch (error) {
    console.error('Get wallpaper error:', error);
    res.status(500).json({ error: 'Failed to fetch wallpaper' });
  }
};

export const deleteWallpaper = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;

    const wallpaper = await prisma.wallpaper.findUnique({
      where: { id },
      select: { creatorId: true, imageUrl: true }
    });

    if (!wallpaper) {
      return res.status(404).json({ error: 'Wallpaper not found' });
    }

    if (wallpaper.creatorId !== req.user?.id) {
      return res.status(403).json({ error: 'Not authorized to delete this wallpaper' });
    }

    // Row first: a leftover file is harmless, a row without its image is not
    await prisma.wallpaper.delete({ where: { id } });

    try {
      await fs.unlink(path.join(UPLOAD_DIR, path.basename(wallpaper.imageUrl)));
    } catch (error) {
      console.error('Failed to delete file:', error);
    }

    res.json({ message: 'Wallpaper deleted successfully' });
  } catch (error) {
    console.error('Delete wallpaper error:', error);
    res.status(500).json({ error: 'Failed to delete wallpaper' });
  }
};
