-- Private bucket for blog illustrations made by the art job on Tim's Mac
-- (petsitter/scripts/art/blog_art.py), one folder per draft:
--   <draft id>/raw/*.jpg     the drawn scenes
--   <draft id>/final/*.jpg   the banner and Facebook images, laid out
--   <draft id>/manifest.json written last; its presence means "finished"
-- Only the blog-pipeline Edge Function touches it, with the service role, so
-- it has no policies: no browser can list or read it. The publish run gets
-- short-lived signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('blog-art', 'blog-art', false, 4000000, array['image/jpeg', 'image/png', 'application/json'])
on conflict (id) do nothing;
