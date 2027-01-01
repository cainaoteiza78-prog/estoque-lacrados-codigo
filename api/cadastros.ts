import { stockRoute } from './_lib/stock.js'
export async function POST(request: Request) { return stockRoute(request,'cadastros') }
