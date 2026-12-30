import { createSocket, type Socket } from 'node:dgram'

export const DISCOVERY_PORT = 47801

/** Answers "where are you?" broadcasts. Resolves null if the port cannot be used: HTTP works without it. */
export function startDiscovery(udpPort: number, pcId: () => string, tcpPort: number): Promise<Socket | null> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4')
    socket.once('error', () => {
      socket.close()
      resolve(null)
    })
    socket.on('message', (message, from) => {
      try {
        const pc = pcId()
        if (message.toString() !== `client-portfolio?1 ${pc}`) return
        const answer = JSON.stringify({ app: 'client-portfolio', v: 1, pc, port: tcpPort })
        socket.send(answer, from.port, from.address, () => {})
      } catch {
        // Nothing to answer.
      }
    })
    socket.bind(udpPort, '0.0.0.0', () => {
      socket.removeAllListeners('error')
      socket.on('error', () => {})
      resolve(socket)
    })
  })
}
