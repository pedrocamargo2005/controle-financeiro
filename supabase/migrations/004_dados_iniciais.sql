-- =====================================================================
-- DADOS INICIAIS: obras definidas pelo usuário e categorias padrão.
-- Nenhuma despesa é criada aqui. A Obra Colina começa com R$ 0,00.
-- =====================================================================

insert into public.obras (nome, apelidos, status, created_by) values
  ('NOVA ALVORADA', array['nova alvorada', 'alvorada'], 'em_andamento', null),
  ('COLINA',        array['colina'],                    'em_andamento', null)
on conflict (nome) do nothing;

-- Categorias padrão (podem ser editadas na tela Configurações)
insert into public.categorias (nome, palavras_chave, cor) values
  ('Material de construção', array['cimento','areia','brita','tijolo','bloco','cal','argamassa','ferro','vergalhão','madeira','telha','piso','revestimento','porcelanato','tinta','depósito','material','materiais','construção','home center'], '#2a78b5'),
  ('Mão de obra',            array['mão de obra','pedreiro','servente','diária','diarista','empreiteiro','pintor','gesseiro','azulejista','carpinteiro'], '#d9822b'),
  ('Elétrica',               array['elétrica','eletrica','fio','cabo','disjuntor','tomada','interruptor','lâmpada','eletricista','quadro'], '#c9a227'),
  ('Hidráulica',             array['hidráulica','hidraulica','cano','tubo','pvc','registro','conexão','caixa d''água','encanador','esgoto'], '#2a9d8f'),
  ('Ferramentas e equipamentos', array['ferramenta','equipamento','aluguel','betoneira','andaime','furadeira','serra','máquina'], '#6c5ce7'),
  ('Transporte e frete',     array['frete','transporte','entrega','carreto','caçamba','cacamba','combustível','gasolina','diesel','uber'], '#8a8f98'),
  ('Alimentação',            array['almoço','almoco','marmita','lanche','refeição','restaurante','padaria','mercado'], '#e76f51'),
  ('Taxas e documentação',   array['taxa','alvará','alvara','prefeitura','cartório','cartorio','art','rrt','crea','cau','licença','imposto','guia','boleto prefeitura'], '#b5838d'),
  ('Serviços terceirizados', array['serviço','servico','terraplanagem','topografia','projeto','instalação','empresa'], '#457b9d'),
  ('Outros',                 array[]::text[], '#9aa0a6')
on conflict (nome) do nothing;
