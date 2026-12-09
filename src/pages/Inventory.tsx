import { useQuery, useQueryClient } from '@tanstack/react-query'
import { es } from '../i18n/es'
import type { ShopApi } from '../api/shop'

export interface InventoryProps {
  shopApi: ShopApi
}

export function Inventory({ shopApi }: InventoryProps) {
  const queryClient = useQueryClient()

  const { data: inventory, isLoading, error } = useQuery({
    queryKey: ['shop', 'inventory'],
    queryFn: () => shopApi.getInventory()
  })

  const handleEquip = async (itemId: string) => {
    await shopApi.equip({ itemId })
    await queryClient.invalidateQueries({ queryKey: ['shop', 'inventory'] })
  }

  if (isLoading) return <div className="page">{es.common.loading}</div>
  if (error) {
    return (
      <div className="page">
        <div className="error-message" role="alert">
          {es.errors.unknown}
        </div>
      </div>
    )
  }

  return (
    <div className="page inventory-page">
      <h1>{es.inventory.title}</h1>

      {inventory && inventory.length === 0 ? (
        <p>{es.inventory.empty}</p>
      ) : (
        <table className="inventory-table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>{es.inventory.type}</th>
              <th>{es.inventory.rarity}</th>
              <th>{es.inventory.acquiredAt}</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            {inventory?.map((item) => (
              <tr key={item.itemId}>
                <td>{item.name}</td>
                <td>{item.type}</td>
                <td>{item.rarity}</td>
                <td>{new Date(item.acquiredAt).toLocaleDateString()}</td>
                <td>
                  {item.equipped ? (
                    <span className="badge badge-equipped">{es.inventory.equipped}</span>
                  ) : (
                    <button
                      onClick={() => handleEquip(item.itemId)}
                      className="btn-primary"
                    >
                      {es.inventory.equip}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}