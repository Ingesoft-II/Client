import { Link } from 'react-router-dom'
import { es } from '../i18n/es'

export function NotFound() {
  return (
    <div className="page not-found-page">
      <h1>{es.notFound.title}</h1>
      <p>{es.notFound.message}</p>
      <Link to="/lobby" className="btn-primary">
        {es.notFound.backHome}
      </Link>
    </div>
  )
}