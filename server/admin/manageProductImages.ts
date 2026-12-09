type ImageActionInput = {
  productId: string
  imageId: string
  administratorId: string
  expectedVersion: string
  action: 'definir-capa' | 'remover'
}

type ImagePosition = {
  id: string
  ordem: number
}

type UpdatedProduct = {
  atualizado_em: string
}

export async function manageProductImage(
  db: D1Database,
  input: ImageActionInput,
): Promise<UpdatedProduct | null> {
  const images = await db.prepare(`
    SELECT id, ordem
    FROM produto_imagens
    WHERE produto_id = ?
    ORDER BY ordem, id
  `).bind(input.productId).all<ImagePosition>()

  const target = images.results.find(
    (image) => image.id === input.imageId,
  )

  if (!target) return null

  const updateProduct = db.prepare(`
    UPDATE produtos
    SET atualizado_em = strftime(
      '%Y-%m-%dT%H:%M:%fZ',
      MAX(
        atualizado_em,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      ),
      '+0.001 seconds'
    )
    WHERE id = ?
      AND status = 'rascunho'
      AND atualizado_em = ?
      AND changes() > 0
    RETURNING atualizado_em
  `).bind(
    input.productId,
    input.expectedVersion,
  )

  if (input.action === 'remover') {
    const results = await db.batch<UpdatedProduct>([
      db.prepare(`
        DELETE FROM produto_imagens
        WHERE id = ?
          AND produto_id = ?
          AND EXISTS (
            SELECT 1
            FROM produtos p
            JOIN administradores a ON a.id = ?
            WHERE p.id = produto_imagens.produto_id
              AND p.status = 'rascunho'
              AND p.atualizado_em = ?
              AND a.ativo = 1
          )
      `).bind(
        input.imageId,
        input.productId,
        input.administratorId,
        input.expectedVersion,
      ),
      updateProduct,
    ])

    return results[1].results[0] ?? null
  }

  const cover = images.results[0]

  if (!cover || cover.id === target.id) {
    return null
  }

  const temporaryOrder =
    Math.max(...images.results.map((image) => image.ordem)) + 1

  if (!Number.isSafeInteger(temporaryOrder)) {
    throw new Error('Posição de imagem inválida.')
  }

  const results = await db.batch<UpdatedProduct>([
    db.prepare(`
      UPDATE produto_imagens
      SET ordem = ?
      WHERE id = ?
        AND produto_id = ?
        AND ordem = ?
        AND EXISTS (
          SELECT 1
          FROM produtos p
          JOIN administradores a ON a.id = ?
          WHERE p.id = produto_imagens.produto_id
            AND p.status = 'rascunho'
            AND p.atualizado_em = ?
            AND a.ativo = 1
        )
        AND EXISTS (
          SELECT 1
          FROM produto_imagens capa
          WHERE capa.produto_id = ?
            AND capa.id = ?
            AND capa.ordem = ?
        )
    `).bind(
      temporaryOrder,
      target.id,
      input.productId,
      target.ordem,
      input.administratorId,
      input.expectedVersion,
      input.productId,
      cover.id,
      cover.ordem,
    ),

    db.prepare(`
      UPDATE produto_imagens
      SET ordem = ?
      WHERE id = ?
        AND produto_id = ?
        AND ordem = ?
        AND changes() > 0
    `).bind(
      target.ordem,
      cover.id,
      input.productId,
      cover.ordem,
    ),

    db.prepare(`
      UPDATE produto_imagens
      SET ordem = ?
      WHERE id = ?
        AND produto_id = ?
        AND ordem = ?
        AND changes() > 0
    `).bind(
      cover.ordem,
      target.id,
      input.productId,
      temporaryOrder,
    ),

    updateProduct,
  ])

  return results[3].results[0] ?? null
}