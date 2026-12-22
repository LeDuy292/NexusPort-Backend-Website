import { Router } from 'express';
import { createManifestRouter } from '../../modules/manifest/manifest.controller';
import { HealthController } from '../controllers/health.controller';
import { createIdentityRouter } from '../../modules/identity/presentation/identity.controller';
import { createAuthRouter } from '../../modules/identity/presentation/auth.controller';
import { createUserRouter } from '../../modules/identity/presentation/user.controller';
import { createBookingRouter } from '../../modules/booking/presentation/booking.controller';
import { createVesselRouter } from '../../modules/vessel/presentation/vessel.controller';
import { createContainerRouter } from '../../modules/container/presentation/container.controller';
import { createYardRouter } from '../../modules/yard/presentation/yard.controller';
import { createGateRouter } from '../../modules/gate/presentation/gate.controller';
import { createDispatcherRouter } from '../../modules/dispatcher/presentation/dispatcher.controller';
import { createVehicleRouter } from '../../modules/vehicle/presentation/vehicle.controller';
import { createDriverRouter } from '../../modules/driver/presentation/driver.controller';
import { createEquipmentRouter } from '../../modules/equipment/presentation/equipment.controller';
import { createReeferRouter } from '../../modules/reefer/presentation/reefer.controller';
import { createTerminalOperationsRouter } from '../../modules/terminal-operations/terminal.controller';
import { createDepartureOutcomesRouter } from '../../modules/terminal-operations/departure-outcomes.controller';

const router = Router();
const healthController = new HealthController();

export interface NodeCoreRouteModule {
  prefix: string;
  tag: string;
  secured: boolean;
  router: Router;
}

export const nodeCoreRouteModules: NodeCoreRouteModule[] = [
  { prefix: '/shipping-line/manifests', tag: 'Manifests', secured: true, router: createManifestRouter() },
  { prefix: '/auth', tag: 'Auth', secured: false, router: createAuthRouter() },
  { prefix: '/users', tag: 'Users', secured: false, router: createUserRouter() },
  { prefix: '/identity', tag: 'Identity', secured: false, router: createIdentityRouter() },
  { prefix: '/bookings', tag: 'Bookings', secured: false, router: createBookingRouter() },
  { prefix: '/vessels', tag: 'Vessels', secured: false, router: createVesselRouter() },
  { prefix: '/containers', tag: 'Containers', secured: true, router: createContainerRouter() },
  { prefix: '/yard', tag: 'Yard', secured: false, router: createYardRouter() },
  { prefix: '/gate', tag: 'Gate', secured: false, router: createGateRouter() },
  { prefix: '/dispatcher', tag: 'Dispatcher', secured: false, router: createDispatcherRouter() },
  { prefix: '/vehicles', tag: 'Vehicles', secured: false, router: createVehicleRouter() },
  { prefix: '/drivers', tag: 'Drivers', secured: false, router: createDriverRouter() },
  { prefix: '/equipment', tag: 'Equipment', secured: false, router: createEquipmentRouter() },
  { prefix: '/reefer', tag: 'Reefer', secured: false, router: createReeferRouter() },
  { prefix: '/terminal-operations', tag: 'TerminalOperations', secured: true, router: createTerminalOperationsRouter() },
  { prefix: '/terminal-departure-outcomes', tag: 'TerminalOperations', secured: true, router: createDepartureOutcomesRouter() },
];

// Health Check
router.get('/health', healthController.check);

// 12 Domain Module Routes
for (const module of nodeCoreRouteModules) router.use(module.prefix, module.router);

export default router;
