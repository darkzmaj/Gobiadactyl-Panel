import { PanelLink, http } from '@pterodactyl/sdk';
import { useQuery } from '@tanstack/react-query';
import {
    Copy,
    Cpu,
    Database,
    FolderTree,
    HardDrive,
    MapPin,
    MemoryStick,
    Network,
    Server,
    ShieldCheck,
    Users,
    type LucideIcon,
} from 'lucide-react';
import { formatBytes } from '../dashboard/format';

interface Resource {
    total: number;
    allocated: number;
    used: number | null;
}

interface NodeRow {
    id: number;
    name: string;
    location: string | null;
    fqdn?: string;
    version?: string | null;
    allocations?: { used: number; total: number };
    status: 'online' | 'maintenance' | 'offline';
    instances: number;
    instances_running: number | null;
    /** total is what the node is configured to offer; host_total is the machine as Wings reports it. */
    ram: Resource & { host_total?: number | null };
    storage: Resource & { host_total?: number | null; host_used?: number | null };
    cpu: { percent: number | null; cores: number | null };
}

interface Overview {
    totals: Record<
        'users' | 'administrators' | 'nodes' | 'instances' | 'databases' | 'locations' | 'mounts' | 'templates',
        number
    >;
    resources: {
        ram: Resource;
        storage: Resource;
        cpu: { percent: number | null; nodes_reporting: number };
        nodes: { total: number; online: number; maintenance: number; offline: number };
    };
    nodes: NodeRow[];
    /** Megabytes across all nodes; `safe` is what can still be allocated without eating into the reserve. */
    allocatable: {
        enabled: boolean;
        reserve_percent: number;
        memory: { total: number; allocated: number; reserved: number; safe: number };
        disk: { total: number; allocated: number; reserved: number; safe: number };
    };
}

const MIB = 1024 * 1024;

type Totals = Overview['totals'];

const CARDS: Array<{ key: keyof Totals; label: string; icon: LucideIcon; to: string; note: (t: Totals) => string }> = [
    { key: 'users', label: 'Users', icon: Users, to: '/panel/users', note: () => 'accounts on this panel' },
    {
        key: 'administrators',
        label: 'Admins',
        icon: ShieldCheck,
        to: '/panel/users',
        note: (t) => `of ${t.users} user${t.users === 1 ? '' : 's'}`,
    },
    { key: 'nodes', label: 'Nodes', icon: Network, to: '/panel/nodes', note: () => 'Wings daemons' },
    { key: 'instances', label: 'Instances', icon: Server, to: '/panel/servers', note: () => 'across all nodes' },
    { key: 'templates', label: 'Templates', icon: Copy, to: '/panel/templates', note: () => 'reusable setups' },
    { key: 'databases', label: 'Databases', icon: Database, to: '/panel/databases', note: () => 'database hosts' },
    { key: 'locations', label: 'Locations', icon: MapPin, to: '/panel/locations', note: () => 'node groups' },
    { key: 'mounts', label: 'Mounts', icon: FolderTree, to: '/panel/mounts', note: () => 'shared mounts' },
];

/** "24.5 / 49.8 GiB", or "512 MiB / 6.84 GiB" when the units differ. */
export function pair(part: number, whole: number): string {
    const [a, unitA] = formatBytes(part).split(' ');
    const [b, unitB] = formatBytes(whole).split(' ');

    return unitA === unitB ? `${a} / ${b} ${unitB}` : `${formatBytes(part)} / ${formatBytes(whole)}`;
}

const share = (part: number, whole: number) => (whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0);

/** What is promised to instances, the reserve kept free, and what can still be handed out, as bytes. */
export function capacity(total: number, allocated: number, reservePercent: number, enforced: boolean) {
    const reserved = enforced ? Math.ceil((total * reservePercent) / 100) : 0;

    return { total, allocated, reserved, available: Math.max(0, total - reserved - allocated) };
}

/**
 * What a node really has for instances. RAM: the machine's memory. Storage: the data disk minus what the system and other
 * files already take on it (disk used minus the instances' own usage). The configured panel size only when Wings did
 * not report the machine.
 */
export function usableOf(resource: Resource & { host_total?: number | null; host_used?: number | null }): number {
    if (!resource.host_total) return resource.total;
    const other = resource.host_used ? Math.max(0, resource.host_used - (resource.used ?? 0)) : 0;

    return Math.max(0, resource.host_total - other);
}

/** One bar split into allocated, reserve and free. */
function SplitBar({
    allocated,
    reserved,
    total,
    label,
}: {
    allocated: number;
    reserved: number;
    total: number;
    label: string;
}) {
    const used = share(allocated, total);
    const kept = Math.min(100 - used, share(reserved, total));

    return (
        <div
            className={'gb-split'}
            role={'img'}
            aria-label={`${label}: ${Math.round(used)}% allocated${reserved ? `, ${Math.round(kept)}% reserved` : ''}`}
        >
            <span
                className={'gb-split-used' + (used >= 90 ? ' crit' : used >= 75 ? ' warn' : '')}
                style={{ width: `${used}%` }}
            />
            {reserved > 0 && <span className={'gb-split-reserve'} style={{ width: `${kept}%` }} />}
        </div>
    );
}

function ReserveBadge({ percent }: { percent: number }) {
    return (
        <span className={'gb-res-badge'} title={'New instances cannot use this share'}>
            <ShieldCheck aria-hidden />
            {percent}% safe reserve
        </span>
    );
}

/**
 * The four numbers that matter, all against what the machine really has (Wings' report), not the size the node is
 * configured to advertise in the panel; that size is only the fallback while a node does not report.
 */
function Facts({ c, used, measured }: { c: ReturnType<typeof capacity>; used: string; measured: boolean }) {
    return (
        <dl className={'gb-res-facts'}>
            <div>
                <dt>Usable{measured ? '' : ' (panel limit, node not reporting)'}</dt>
                <dd>{formatBytes(c.total)}</dd>
            </div>
            <div>
                <dt>Safe to allocate{c.reserved > 0 ? ` (keeps ${formatBytes(c.reserved)} free)` : ''}</dt>
                <dd>{formatBytes(c.available)}</dd>
            </div>
            <div>
                <dt>Allocated</dt>
                <dd>{pair(c.allocated, c.total)}</dd>
            </div>
            <div>
                <dt>In use now</dt>
                <dd>{used}</dd>
            </div>
        </dl>
    );
}

function ResourceCard(props: {
    title: string;
    icon: LucideIcon;
    usable: number;
    measured: boolean;
    allocated: number;
    used: number | null;
    reservePercent: number;
    enforced: boolean;
}) {
    const { title, icon: Icon, reservePercent, enforced } = props;
    const c = capacity(props.usable, props.allocated, reservePercent, enforced);

    return (
        <div className={'gb-res'}>
            <div className={'gb-res-head'}>
                <span className={'gb-res-title'}>
                    <Icon aria-hidden />
                    {title}
                </span>
                {enforced && reservePercent > 0 && <ReserveBadge percent={reservePercent} />}
            </div>
            <div className={'gb-res-value'}>{formatBytes(c.available)}</div>
            <div className={'gb-res-caption'}>safe to allocate</div>
            <SplitBar allocated={c.allocated} reserved={c.reserved} total={c.total} label={title} />
            <Facts
                c={c}
                used={props.used === null ? 'unavailable' : formatBytes(props.used)}
                measured={props.measured}
            />
        </div>
    );
}

function CpuCard({
    percent,
    reporting,
    total,
    cores,
}: {
    percent: number | null;
    reporting: number;
    total: number;
    cores: number;
}) {
    return (
        <div className={'gb-res'}>
            <div className={'gb-res-head'}>
                <span className={'gb-res-title'}>
                    <Cpu aria-hidden />
                    CPU
                </span>
            </div>
            <div className={'gb-res-value'}>{percent === null ? 'n/a' : `${percent}%`}</div>
            <div className={'gb-res-caption'}>
                {percent === null ? 'no node is reporting' : `busy across ${cores} core${cores === 1 ? '' : 's'}`}
            </div>
            <SplitBar allocated={percent ?? 0} reserved={0} total={100} label={'CPU'} />
            <dl className={'gb-res-facts'}>
                <div>
                    <dt>Nodes reporting</dt>
                    <dd>
                        {reporting} of {total}
                    </dd>
                </div>
            </dl>
        </div>
    );
}

function NodeResource(props: {
    title: string;
    icon: LucideIcon;
    resource: Resource & { host_total?: number | null; host_used?: number | null };
    live: string;
    reservePercent: number;
    enforced: boolean;
}) {
    const { title, icon: Icon, resource, reservePercent, enforced } = props;
    const usable = usableOf(resource);
    const c = capacity(usable, resource.allocated, reservePercent, enforced);

    return (
        <div className={'gb-node-res'}>
            <div className={'gb-node-res-head'}>
                <span className={'gb-res-title'}>
                    <Icon aria-hidden />
                    {title}
                </span>
            </div>
            <SplitBar allocated={c.allocated} reserved={c.reserved} total={c.total} label={`${title} allocated`} />
            <Facts c={c} used={props.live} measured={!!resource.host_total} />
        </div>
    );
}

function NodeCard({ node, reservePercent, enforced }: { node: NodeRow; reservePercent: number; enforced: boolean }) {
    const offline = node.status === 'offline';
    const live = (used: number | null) => (offline ? 'offline' : used === null ? 'unavailable' : formatBytes(used));
    const tone =
        node.status === 'online'
            ? 'gb-badge-success'
            : node.status === 'maintenance'
              ? 'gb-badge-warning'
              : 'gb-badge-danger';
    const cpu =
        node.cpu.percent === null
            ? offline
                ? 'offline'
                : 'unavailable'
            : `${node.cpu.percent}%${node.cpu.cores ? ` of ${node.cpu.cores} cores` : ''}`;

    return (
        <div className={'gb-node is-' + node.status}>
            <header>
                <div>
                    <PanelLink destination={{ to: '/panel/nodes/$id', params: { id: String(node.id) } } as never}>
                        {node.name}
                    </PanelLink>
                    <div className={'gb-sub'}>
                        {node.location ?? 'No location'}
                        {node.fqdn ? ` · ${node.fqdn}` : ''}
                    </div>
                </div>
                <span className={'gb-badge ' + tone}>{node.status}</span>
            </header>
            <dl className={'gb-node-facts'}>
                <div>
                    <dt>Instances</dt>
                    <dd>
                        {node.instances}
                        {node.instances_running !== null && ` (${node.instances_running} running)`}
                    </dd>
                </div>
                {node.allocations && (
                    <div>
                        <dt>Allocations</dt>
                        <dd>
                            {node.allocations.used} / {node.allocations.total}
                        </dd>
                    </div>
                )}
                <div>
                    <dt>Wings</dt>
                    <dd>{node.version ?? 'n/a'}</dd>
                </div>
            </dl>
            <NodeResource
                title={'RAM'}
                icon={MemoryStick}
                resource={node.ram}
                live={live(node.ram.used)}
                reservePercent={reservePercent}
                enforced={enforced}
            />
            <NodeResource
                title={'Storage'}
                icon={HardDrive}
                resource={node.storage}
                live={live(node.storage.used)}
                reservePercent={reservePercent}
                enforced={enforced}
            />
            <div className={'gb-node-res'}>
                <div className={'gb-node-res-head'}>
                    <span className={'gb-res-title'}>
                        <Cpu aria-hidden />
                        CPU
                    </span>
                    <span>{cpu}</span>
                </div>
                <SplitBar allocated={node.cpu.percent ?? 0} reserved={0} total={100} label={'CPU'} />
            </div>
        </div>
    );
}

export default function OverviewPanel() {
    const { data, isPending, isError } = useQuery({
        queryKey: ['gobia-core', 'admin', 'overview'],
        queryFn: async () => (await http.get<Overview>('/api/admin/extensions/gobia-core/overview')).data,
        staleTime: 30_000,
        refetchInterval: 60_000,
    });

    if (isPending) {
        return (
            <section aria-label={'Gobia overview'}>
                <div className={'gb-stats gb-stats-lg'}>
                    {CARDS.map((card) => (
                        <div key={card.key} className={'gb-skeleton'} style={{ height: 96, borderRadius: 14 }} />
                    ))}
                </div>
            </section>
        );
    }
    if (isError) return <p className={'gb-badge gb-badge-danger'}>The overview could not be loaded.</p>;

    const { ram, storage, cpu, nodes } = data.resources;
    const { allocatable } = data;
    const enforced = allocatable.enabled;
    const reserve = allocatable.reserve_percent;
    const sum = (pick: (node: NodeRow) => number) => data.nodes.reduce((total, node) => total + pick(node), 0);
    const measured = (key: 'ram' | 'storage') => data.nodes.every((node) => !!node[key].host_total);
    const usable = (key: 'ram' | 'storage') => sum((node) => usableOf(node[key]));
    const cores = data.nodes.reduce((sum, node) => sum + (node.cpu.percent === null ? 0 : (node.cpu.cores ?? 0)), 0);

    return (
        <section aria-label={'Gobia overview'} className={'gb-overview'}>
            <div className={'gb-stats gb-stats-lg'}>
                {CARDS.map(({ key, label, icon: Icon, to, note }) => (
                    <PanelLink key={key} destination={{ to } as never} className={'gb-stat'}>
                        <span className={'gb-stat-icon'}>
                            <Icon aria-hidden />
                        </span>
                        <span>
                            <span className={'gb-num'}>{data.totals[key].toLocaleString()}</span>
                            <span className={'gb-label'}>{label}</span>
                            <span className={'gb-note'}>{note(data.totals)}</span>
                        </span>
                    </PanelLink>
                ))}
            </div>

            <div className={'gb-section-title'}>Resources across all nodes</div>
            <div className={'gb-res-grid'}>
                <ResourceCard
                    title={'RAM'}
                    icon={MemoryStick}
                    usable={usable('ram')}
                    measured={measured('ram')}
                    allocated={ram.allocated}
                    used={ram.used}
                    reservePercent={reserve}
                    enforced={enforced}
                />
                <ResourceCard
                    title={'Storage'}
                    icon={HardDrive}
                    usable={usable('storage')}
                    measured={measured('storage')}
                    allocated={storage.allocated}
                    used={storage.used}
                    reservePercent={reserve}
                    enforced={enforced}
                />
                <CpuCard percent={cpu.percent} reporting={cpu.nodes_reporting} total={nodes.total} cores={cores} />
            </div>

            <div className={'gb-section-title'}>Nodes</div>
            <div className={'gb-nodes'}>
                {data.nodes.length === 0 && <div className={'gb-muted'}>No nodes have been created yet.</div>}
                {data.nodes.map((node) => (
                    <NodeCard key={node.id} node={node} reservePercent={reserve} enforced={enforced} />
                ))}
            </div>

            {/* Heads the activity log that the overview page renders right after this panel. */}
            <div className={'gb-section-title gb-overview-activity'}>Recent activity</div>
        </section>
    );
}
