-- =====================================================================
-- STORAGE: bucket PRIVADO para comprovantes
-- Arquivos só são acessados por membros, via links temporários
-- (signed URLs) gerados no momento da visualização.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'comprovantes', 'comprovantes', false,
  10485760, -- 10 MB por arquivo
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
)
on conflict (id) do update set public = false;

create policy "comprovantes: membros veem"
  on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and public.eh_membro());

create policy "comprovantes: membros enviam"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and public.eh_membro());

create policy "comprovantes: pessoas excluem"
  on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and public.eh_pessoa());
