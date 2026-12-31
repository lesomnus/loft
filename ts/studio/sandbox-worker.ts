/**
 * The worker the sandbox's server runs in. The two imports have to be in one
 * file: the first puts SQLite where the program the second runs looks for it.
 *
 * @module
 */

import 'sqlite3-wasm-go'
import '@lesomnus/grpc-dgram/wasm/worker'
