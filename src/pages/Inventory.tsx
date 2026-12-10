import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { es } from '../i18n/es'
import { Toasts, useToasts } from '../components/Toasts'
import { ApiError } from '../api/http'
import type { ShopApi } from '../api/shop'

export interface InventoryProps {
  shopApi: ShopApi
}

export function Inventory({ shopApi }: InventoryProps) {
  const queryClient = useQueryClient()
  const { toasts, addToast, removeToast } = useToasts()
  const [equippingId, setEquippingId] = useState<string | null>(null)

  const { data: inventory, isLoading, error } = useQuery({
    queryKey: ['shop', 'inventory'],
    queryFn: () => shopApi.getInventory()
  })

  const handleEquip = async (itemId: string) => {
    setEquippingId(itemId)
    try {
      await shopApi.equip({ itemId })
      await queryClient.invalidateQueries({ queryKey: ['shop', 'inventory'] })
      addToast('success', es.inventory.equippedSuccess)
    } catch (err) {
      const message = err instanceof ApiError && err.detail ? err.detail : es.errors.unknown
      addToast('error', message)
    } finally {
      setEquippingId(null)
    }
  }

  if (isLoading) {
    return (
      <div className="page" role="status" aria-live="polite">
        {es.common.loading}
      </div>
    )
  }

  if (error) {
    const message = error instanceof ApiError && error.detail ? error.detail : es.errors.unknown
    return (
      <div className="page">
        <div className="error-message" role="alert">
          {message}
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
              <th>{es.inventory.name}</th>
              <th>{es.inventory.type}</th>
              <th>{es.inventory.rarity}</th>
              <th>{es.inventory.acquiredAt}</th>
              <th>{es.inventory.source}</th>
              <th>{es.inventory.action}</th>
            </tr>
          </thead>
          <tbody>
            {inventory?.map((item) => (
              <tr key={item.itemId}>
                <td>{item.name}</td>
                <td>{item.type}</td>
                <td>{item.rarity}</td>
                <td>{new Date(item.acquiredAt).toLocaleDateString()}</td>
                <td>{item.source}</td>
                <td>
                  {item.equipped ? (
                    <span className="badge badge-equipped">{es.inventory.equipped}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleEquip(item.itemId)}
                      disabled={equippingId !== null}
                      className="btn-primary"
                    >
                      {equippingId === item.itemId ? es.common.loading : es.inventory.equip}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Toasts toasts={toasts} onRemove={removeToast} />
    </div>
  )
}