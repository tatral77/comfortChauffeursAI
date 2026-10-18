export interface CmsPageDto {
  id: string;
  slug: string;
  title: string;
  content: string;
  status: 'draft' | 'published';
  updatedAt: string;
}

export interface UpdateCmsPageDto {
  title: string;
  content: string;
  status: 'draft' | 'published';
}
