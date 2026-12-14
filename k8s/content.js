window.MODULE_DATA = {
  "meta": {
    "id": "k8s",
    "title": "Kubernetes",
    "mark": "K8",
    "kicker": "CLUSTER SYSTEMS",
    "eyebrow": "KUBERNETES FOR TEST ENGINEERS",
    "headline": "把集群学成状态机和验收条件",
    "summary": "控制面、Pod、工作负载、网络、存储、调度、权限和控制器，按“期望状态、实际状态、如何断言”来记。示例用通用资源名，不代表任何一套内部部署。",
    "updated": "2026-12",
    "highlights": [
      {"tag": "01", "title": "声明式，而不是跑完即走", "text": "你提交的是期望状态。控制器不断把实际状态往期望上靠。测试要等条件达成，而不是等 YAML 提交返回 200。"},
      {"tag": "02", "title": "探针各管一件事", "text": "启动探针挡住过早的存活检查，存活失败会重启容器，就绪失败只是从 Service 端点摘掉。"},
      {"tag": "03", "title": "权限在 API 层生效", "text": "RBAC 决定这个身份能不能对哪类资源做哪个动词。前端隐藏按钮、容器里没有 kubectl，都不等于没有权限。"}
    ]
  },
  "lessons": [
    {
      "id": "control",
      "title": "控制面、节点与对象",
      "one": "集群把期望状态存在 API 里，由控制器和 kubelet 去落实。",
      "principle": "kube-apiserver 是唯一入口，etcd 保存对象。scheduler 给还没绑定节点的 Pod 选节点，controller-manager 里跑着 Deployment、节点、任务等一批控制器。节点上 kubelet 对容器运行时创建 Pod，kube-proxy 或 CNI 的数据面负责 Service 转发。对象用 apiVersion、kind、namespace、name 唯一标识。清单被接受只说明通过了准入，不说明 Pod 已经就绪。",
      "flow": ["kubectl 或控制器写 API", "etcd 保存对象", "控制器观察差异", "kubelet 创建容器", "状态回写"],
      "pitfalls": ["把 API 返回成功当成业务就绪", "忽略准入插件和 ResourceQuota 会在创建后改写或拒绝对象", "控制面组件本身也是被部署出来的，排查时要先确认 API 是否可用", "名字相同但命名空间不同，是两个对象"],
      "testView": "提交合法对象、缺字段、超出配额、引用不存在的 ConfigMap。分别期望：最终 Ready、校验错误、Forbidden 或配额失败、Pod 停在容器创建错误。每次记录 resourceVersion 和事件，而不是只看命令退出码。",
      "lang": "yaml",
      "code": "apiVersion: v1\nkind: Namespace\nmetadata:\n  name: demo\n---\napiVersion: v1\nkind: Pod\nmetadata:\n  name: pause\n  namespace: demo\nspec:\n  containers:\n    - name: pause\n      image: registry.k8s.io/pause:3.10"
    },
    {
      "id": "pod",
      "title": "Pod 生命周期与探针",
      "one": "Pod 是调度单位。里面的容器共享网络和存储，但各自有探针和重启计数。",
      "principle": "阶段有 Pending、Running、Succeeded、Failed、Unknown。真正能用来判断的是 conditions：PodScheduled、Initialized、ContainersReady、Ready。startupProbe 在成功前会按住 liveness 和 readiness，用来照顾慢启动。liveness 失败导致 kubelet 杀容器并按重启策略拉起。readiness 失败只把 Pod 从 Service 端点移除。CrashLoopBackOff 是重启退避后的现象，不是根因。",
      "flow": ["调度", "拉镜像", "启动探针", "存活与就绪", "进入或不进入端点"],
      "pitfalls": ["存活探针写成依赖外部服务，外部抖动会把本进程重启掉", "就绪从不失败，流量打进还不能服务的 Pod", "init 容器失败时主容器根本不会启动", "OOMKilled 和业务退出码要分开看"],
      "testView": "四条：正常就绪、镜像拉取失败、存活探针连续失败、就绪探针失败但进程仍在。最后一条期望重启次数不增加，Service 端点里没有这个 Pod。",
      "lang": "yaml",
      "code": "startupProbe:\n  httpGet: {path: /healthz, port: 8080}\n  failureThreshold: 30\n  periodSeconds: 2\nreadinessProbe:\n  httpGet: {path: /ready, port: 8080}\nlivenessProbe:\n  httpGet: {path: /live, port: 8080}"
    },
    {
      "id": "workload",
      "title": "Deployment、StatefulSet、DaemonSet 与 Job",
      "one": "工作负载控制器决定有几个 Pod、身份稳不稳定、升级时怎么替换。",
      "principle": "Deployment 通过 ReplicaSet 保持无状态副本，滚动更新看 maxUnavailable 和 maxSurge。StatefulSet 给 Pod 稳定序号、稳定网络名，并用 volumeClaimTemplates 为每个序号准备盘，适合有身份的存储或选举。DaemonSet 在每个符合条件的节点跑一份。Job 追的是成功次数，CronJob 按计划创建 Job。更新策略会决定测试时能不能看到新旧版本同时存在。",
      "flow": ["控制器计算差异", "创建或删除 Pod", "等待就绪", "推进或回滚版本"],
      "pitfalls": ["StatefulSet 删除 Pod 不会默认删掉它的 PVC", "滚动更新没有就绪探针时，不就绪的新版本也会被当成完成", "Job 的重启策略是 Never 或 OnFailure，不是 Always", "回滚 Deployment 回的是上一份 ReplicaSet，不自动清理已经写到集群外的数据"],
      "testView": "Deployment 在 maxUnavailable=0 时，新版本未就绪则旧版本副本数不下降。StatefulSet 重建同一序号，卷里的数据还在。Job 成功次数达到 completions 后不再起新 Pod。",
      "lang": "shell",
      "code": "kubectl rollout status deploy/api -n demo\nkubectl rollout history deploy/api -n demo\nkubectl get pods -n demo -l app=api -o wide"
    },
    {
      "id": "net",
      "title": "Service、Ingress 与网络策略",
      "one": "Service 给出稳定虚拟地址，CNI 决定包怎么走，网络策略决定谁能访问谁。",
      "principle": "ClusterIP 只在集群内可达。NodePort 和 LoadBalancer 把端口暴露到节点或外部负载均衡。ExternalName 是 DNS 别名，没有代理。无头 Service 不做集群虚拟 IP，用来给 StatefulSet 提供每个 Pod 的 DNS。Ingress 或 Gateway API 提供七层路由，但必须有对应控制器，对象本身不会转发流量。NetworkPolicy 由 CNI 实现，没有策略时通常是全通；要做隔离必须显式默认拒绝，并确认所用 CNI 真的执行策略。",
      "flow": ["Pod 标签", "Service 选择端点", "kube-proxy 或 eBPF 转发", "策略决定放行"],
      "pitfalls": ["Service 有 IP 但 Endpoints 为空，请求会超时或被拒绝", "Ingress 对象创建成功，控制器没装", "NetworkPolicy 选错命名空间，测试以为隔离了其实没有", "从 Pod 里访问的是 Service DNS，和宿主机 curl NodePort 不是同一条路径"],
      "testView": "标签匹配时端点数量等于就绪 Pod 数。就绪失败后端点减少。默认拒绝策略下，允许的客户端通、不允许的客户端超时或被重置。没有控制器时，Ingress 的地址应保持为空，用例不能假装它已经对外服务。",
      "lang": "yaml",
      "code": "apiVersion: v1\nkind: Service\nmetadata:\n  name: api\nspec:\n  selector:\n    app: api\n  ports:\n    - port: 80\n      targetPort: 8080"
    },
    {
      "id": "storage",
      "title": "卷、PV 与 CSI",
      "one": "容器可写层是临时的。要跨 Pod 重建留下数据，必须使用卷，并由存储类决定谁来提供盘。",
      "principle": "emptyDir 随 Pod 删除消失，同 Pod 内的容器可以共享。ConfigMap 和 Secret 以文件或环境变量注入，更新后是否立刻可见取决于挂载传播，环境变量不会热更新。PVC 向 StorageClass 要容量，PV 由 CSI 供给。访问模式 RWO、ROX、RWX 决定能不能被多个节点同时挂。回收策略 Delete 或 Retain 决定 PVC 删除后盘还在不在。WaitForFirstConsumer 会等 Pod 调度后再创建盘，避免盘和节点不在同一可用区。",
      "flow": ["PVC 申请", "等待或绑定 PV", "kubelet 挂载", "Pod 删除后按回收策略处理"],
      "pitfalls": ["RWO 盘被挂到另一个节点上的新 Pod，会一直 ContainerCreating", "删了 StatefulSet 但 PVC 还在，下次测试读到旧数据", "把 Secret 打进镜像或写进命令行参数，日志里会泄漏", "配额不足和存储类不存在，事件文本不同"],
      "testView": "写入文件，删 Pod 再起，emptyDir 应丢失，PVC 应还在。两个节点争用 RWO 时，后一个 Pod 不应 Ready。删除 PVC 后按回收策略检查底层卷是消失还是保留。",
      "lang": "yaml",
      "code": "volumeClaimTemplates:\n  - metadata:\n      name: data\n    spec:\n      accessModes: [\"ReadWriteOnce\"]\n      resources:\n        requests:\n          storage: 1Gi\n      storageClassName: standard"
    },
    {
      "id": "schedule",
      "title": "调度、亲和与污点",
      "one": "Pod 能不能跑起来，先看资源、污点和亲和，再看镜像和探针。",
      "principle": "requests 参与调度，limits 限制运行时上限。只写 limit 不写 request 时，调度行为要按版本和 LimitRange 核对，不能凭感觉。nodeSelector 是硬条件。亲和性可以要求和某些 Pod 放一起或躲开。污点在节点上，容忍在 Pod 上：NoSchedule 影响新调度，NoExecute 还会赶走已经在跑且不容忍的 Pod。拓扑分布约束用来避免副本全挤在一个可用区。优先级低的 Pod 可能被抢占。",
      "flow": ["过滤不可行节点", "给可行节点打分", "绑定", "kubelet 再做准入"],
      "pitfalls": ["Pending 不总是资源不够，也可能是污点、亲和、PVC 可用区或节点选择器", "亲和写错却没有任何 Pod 匹配，调度会一直等", "节点 NotReady 和 Pod 未调度要看不同对象", "测试集群只有一个节点时，反亲和用例没有意义"],
      "testView": "资源请求大于所有节点应 Pending，事件写资源不足。给节点打 NoSchedule 且 Pod 不容忍，不应绑定该节点。两个副本加跨节点反亲和，在双节点集群上应分开；收成单节点时期望 Pending 或明确的调度失败。",
      "lang": "shell",
      "code": "kubectl describe pod api-0 -n demo | sed -n '/Events/,$p'\nkubectl get pod api-0 -n demo -o jsonpath='{.status.conditions}'"
    },
    {
      "id": "scale",
      "title": "HPA、请求与中断预算",
      "one": "自动扩缩看的是指标和稳定窗口，不是瞬时 CPU 抖动。",
      "principle": "HPA 按当前指标与目标的比例计算期望副本。CPU 利用率的分母是 request，不是 limit。扩容和缩容都有稳定窗口，避免来回抖动。指标来自 metrics-server 或自定义指标适配器，没有指标时 HPA 不会正确动作。PodDisruptionBudget 限制自愿中断时最少可用副本，节点维护会受它约束，OOM 或探针杀容器不属于这个预算。VPA 改请求值，和 HPA 同时改 CPU request 会互相干扰。",
      "flow": ["采集指标", "计算期望副本", "等待稳定窗口", "变更 Deployment 副本"],
      "pitfalls": ["没写 CPU request，按利用率扩缩没有分母", "压测时间短于稳定窗口，看不到扩容", "副本变了但新 Pod 未就绪，容量并没有增加", "PDB 设成 minAvailable 等于副本数，会导致正常排空无法进行"],
      "testView": "在固定请求值下抬高 CPU，期望副本数上升且新 Pod Ready 后端点增加。指标接口不可用时，HPA 状态应报错而不是静默保持。缩容后仍满足 PDB。",
      "lang": "yaml",
      "code": "apiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata:\n  name: api\nspec:\n  scaleTargetRef:\n    apiVersion: apps/v1\n    kind: Deployment\n    name: api\n  minReplicas: 2\n  maxReplicas: 6\n  metrics:\n    - type: Resource\n      resource:\n        name: cpu\n        target:\n          type: Utilization\n          averageUtilization: 70"
    },
    {
      "id": "rbac",
      "title": "身份、RBAC 与准入",
      "one": "认证回答你是谁，RBAC 回答你能不能对这个对象做这个动词。",
      "principle": "用户、ServiceAccount 或通过 kubeconfig 进来的身份先被认证，再由 Role 或 ClusterRole 里的规则授权。RoleBinding 只在一个命名空间生效，ClusterRoleBinding 在整个集群生效。ServiceAccount 是 Pod 的身份，令牌被挂进容器后，容器里的进程就拥有这份权限。准入包括变更和校验，ResourceQuota、LimitRange 和策略引擎可以拒绝或改写对象。权限测试要用 impersonate 或最小权限账号，不能用集群管理员 kubeconfig 代表租户。",
      "flow": ["认证身份", "匹配 Role 规则", "准入校验或改写", "API 持久化或拒绝"],
      "pitfalls": ["列表接口被过滤，不代表按名字直接获取也会被拒绝", "只禁了 delete 没禁 patch，对象仍可能被改掉", "把管理员 kubeconfig 装进测试 Pod", "ClusterRole 被多个 Binding 引用，改一处影响所有命名空间"],
      "testView": "同一请求用允许的账号成功，用另一个命名空间的账号得到 403。动词覆盖 get、list、watch、create、update、patch、delete。Secret 的读权限单独测，不能因为能看 Pod 就推断能看 Secret。",
      "lang": "shell",
      "code": "kubectl auth can-i create deployments --as system:serviceaccount:demo:runner -n demo\nkubectl auth can-i get secrets --as system:serviceaccount:demo:runner -n demo"
    },
    {
      "id": "operator",
      "title": "CRD、控制器与调和循环",
      "one": "自定义资源描述期望，控制器反复调和实际状态，并且必须能安全地重入。",
      "principle": "CRD 定义新的 API 类型。控制器 watch 对象，比较 spec 和外部世界，再写 status。这是水平触发：每隔一段时间或每次变更都可能再跑，所以创建外部资源必须幂等。finalizer 让删除先停在“正在删除”，控制器清理完外部资源后再去掉 finalizer。informer 缓存可能短暂落后于 API。status 里的条件和事件才是测试该等待的信号，不要解析控制器日志当唯一断言。",
      "flow": ["写入自定义资源", "控制器观察到差异", "调用外部系统", "更新 status", "删除时先走 finalizer"],
      "pitfalls": ["调和失败却把 status 写成 Ready", "没有 finalizer，删对象后外部负载均衡还在", "用生成名但不做幂等，重试就创建出两份资源", "只在内存里记状态，控制器重启后重复执行"],
      "testView": "创建、更新规格、重复投递同一事件、删除。期望外部资源数量不随重试增加，status 条件与外部系统一致。控制器进程杀掉重启后，应继续收敛而不是再创建一份。",
      "lang": "text",
      "code": "期望：spec.replicas = 2\n实际：外部系统只有 1 个实例\n动作：补齐到 2，写入 Ready=False 直到探测通过\n再次触发：发现已是 2，不再创建"
    },
    {
      "id": "verify",
      "title": "排障顺序与测试分层",
      "one": "先看对象状态和事件，再看容器日志，最后才进容器。测试也按这三层取证。",
      "principle": "事件解释最近发生了什么：调度失败、拉镜像、挂卷、探针。容器状态里的 waiting.reason、exitCode、OOMKilled 比一段业务日志更适合做稳定断言。日志用于根因。临时调试容器可以看文件系统，但不应当作测试步骤。本地可以用 kind 或 k3d 起真实控制面，用 envtest 只测控制器对 API 的反应，用更轻的假节点覆盖规模。混沌测试要先声明爆炸半径和清理动作。",
      "flow": ["get 与 describe", "看事件和容器状态", "看日志", "核对依赖和权限", "留下可复现的 YAML"],
      "pitfalls": ["把 CrashLoopBackOff 写成根因", "在共享集群做删节点实验且没有隔离命名空间", "断言事件字符串的全文，文案一变测试就碎", "只在有 kubeconfig 管理员权限的环境通过"],
      "testView": "每类失败留一个最小 YAML：错误镜像、错误配置引用、探针失败、权限不足、卷挂载超时。断言用 reason、退出码和条件，不断言整段事件消息。测试结束删除命名空间，并确认 PVC、LoadBalancer 这类外部副作用也没了。",
      "lang": "shell",
      "code": "kubectl get pods -n demo -o custom-columns=NAME:.metadata.name,READY:.status.containerStatuses[*].ready,REASON:.status.containerStatuses[*].state.waiting.reason\nkubectl get events -n demo --sort-by=.lastTimestamp"
    }
  ],
  "questions": [
    {"id": "k8-01", "topic": "架构", "question": "控制面和节点各自负责什么？", "answer": "控制面的 apiserver 接收请求并读写 etcd，scheduler 绑定 Pod，控制器把期望状态推向实际。节点上的 kubelet 创建容器并上报状态，网络数据面把 Service 流量转到 Pod。", "followups": ["API 可用但调度器挂了，新建 Pod 会停在什么状态？"], "testing": ["停掉调度器后新建 Pod 应保持 Pending 且没有 nodeName；恢复后应被绑定。"]},
    {"id": "k8-02", "topic": "架构", "question": "提交 YAML 成功，为什么服务还不能访问？", "answer": "API 成功只说明对象被接受。后面还有调度、拉镜像、挂卷、启动和就绪探针。Service 还要等到 Pod 就绪才有端点。", "followups": ["准入插件会在什么时候改写你提交的对象？"], "testing": ["记录提交时刻和 Ready 时刻。注入错误镜像，提交仍成功，Pod 应停在 ImagePullBackOff。"]},
    {"id": "k8-03", "topic": "Pod", "question": "存活探针和就绪探针的失败后果有什么不同？", "answer": "存活失败，kubelet 重启容器。就绪失败，容器继续跑，但 Pod 从 Service 端点移除，不再接新流量。启动探针成功前，后两者不会开始判定。", "followups": ["慢启动服务如果只配了很短的存活探针会怎样？"], "testing": ["就绪失败时期望端点数下降、重启次数不变。存活失败时期望重启次数增加。"]},
    {"id": "k8-04", "topic": "Pod", "question": "CrashLoopBackOff 是根因吗？", "answer": "不是。它表示容器反复退出，kubelet 正在拉长重启间隔。根因在退出码、OOMKilled、拉镜像或应用日志里。", "followups": ["退出码 137 通常提示什么？"], "testing": ["构造立即退出的进程，断言 waiting.reason 最终出现 CrashLoopBackOff，并同时记录上一次退出码。"]},
    {"id": "k8-05", "topic": "Pod", "question": "同一个 Pod 里的两个容器如何通信？", "answer": "它们共享网络命名空间，用 localhost 加容器端口即可。存储要共享的话必须挂同一个卷。进程空间默认不共享，除非显式打开。", "followups": ["边车挂了，主容器还会被视为就绪吗？"], "testing": ["边车只监听本地端口，主容器通过 localhost 访问。边车退出后，按探针定义期望整个 Pod 未就绪或主容器仍在。"]},
    {"id": "k8-06", "topic": "工作负载", "question": "Deployment 滚动更新怎样才算安全？", "answer": "用就绪探针判断新 Pod，maxUnavailable 控制一次能少几个，maxSurge 控制能多几个。新版本没有就绪时，不应把旧的就绪副本减到承诺以下。", "followups": ["回滚会把数据库迁移也回滚吗？"], "testing": ["新镜像的就绪探针一直失败，旧副本数保持可服务。修复镜像后 rollout status 成功。"]},
    {"id": "k8-07", "topic": "工作负载", "question": "StatefulSet 比 Deployment 多了什么？", "answer": "稳定的 Pod 序号和主机名，按序创建或删除的能力，以及每个序号自己的 PVC。重建同一个序号会重新挂上原来的盘。", "followups": ["删掉 Pod 后 PVC 还在吗？"], "testing": ["向序号 0 的卷写标记，删除该 Pod，新 Pod 就绪后标记仍在。"]},
    {"id": "k8-08", "topic": "工作负载", "question": "Job 和长期运行的 Deployment 怎么断言？", "answer": "Job 看成功次数和失败次数，完成后 Pod 可以是 Succeeded。Deployment 看就绪副本是否持续等于期望，Pod 不应退出。两者的重启策略也不同。", "followups": ["并行 Job 怎样避免两个 Pod 做同一份副作用？"], "testing": ["completions 为 1 时只应有一个成功 Pod。应用失败超过 backoffLimit 后 Job 状态为失败。"]},
    {"id": "k8-09", "topic": "网络", "question": "ClusterIP、NodePort、LoadBalancer 有什么差别？", "answer": "ClusterIP 只在集群网络里访问。NodePort 在每个节点开一个高位端口。LoadBalancer 让平台再分配一个外部地址。三者都可以把流量送到标签匹配且就绪的 Pod。", "followups": ["ExternalName 会做端口转发吗？"], "testing": ["从另一个 Pod 访问 ClusterIP。从未就绪的 Pod 不应出现在端点里。"]},
    {"id": "k8-10", "topic": "网络", "question": "Service 有地址，请求却超时，先查什么？", "answer": "先看 Endpoints 或 EndpointSlice 是否为空，再看 Pod 是否就绪、标签是否匹配、容器是否监听了 targetPort，以及网络策略有没有把来源挡住。", "followups": ["标签改了一个字，会发生什么？"], "testing": ["故意改错 selector，端点应为空。改回后端点恢复，请求成功。"]},
    {"id": "k8-11", "topic": "网络", "question": "创建了 Ingress 对象，是不是就已经有了七层路由？", "answer": "不是。Ingress 或 Gateway 只是期望。必须有对应控制器监听对象并配置实际代理。没有控制器时，地址会一直空着。", "followups": ["Ingress 和 Gateway API 在测试上最重要的差别是什么？"], "testing": ["未安装控制器时断言地址为空。安装后用主机名访问，路径和后端服务应匹配，错误路径应得到控制器定义的 404。"]},
    {"id": "k8-12", "topic": "网络", "question": "NetworkPolicy 为什么有时写了也不生效？", "answer": "策略要由 CNI 执行。有的网络插件不实现 NetworkPolicy，对象会被接受但数据包照样通过。隔离测试必须在声明支持策略的插件上做，并先放一条默认拒绝。", "followups": ["只写了允许出站，入站还是全通吗？"], "testing": ["默认拒绝后，白名单客户端通，其他客户端失败。换一个不实现策略的环境时，这条用例应被显式跳过而不是算通过。"]},
    {"id": "k8-13", "topic": "存储", "question": "emptyDir、ConfigMap 和 PVC 的生命周期有什么不同？", "answer": "emptyDir 跟 Pod 走，Pod 删除数据就没了。ConfigMap 是配置快照，文件挂载可能随后更新，环境变量不会。PVC 绑定的卷可以在 Pod 重建后继续存在，直到 PVC 和回收策略把它处理掉。", "followups": ["改了 ConfigMap，已经启动的进程何时能看见？"], "testing": ["三类卷各写或各改一次，删除 Pod 再检查。环境变量注入的配置在滚动更新前应保持旧值。"]},
    {"id": "k8-14", "topic": "存储", "question": "ReadWriteOnce 在多节点时会带来什么失败？", "answer": "盘通常只能挂到一个节点。新 Pod 被调度到别的节点时，会停在挂载阶段。测试数据要用允许的访问模式，或者把 Pod 固定到已挂载的节点。", "followups": ["删 Pod 但卷还挂在旧节点上，新 Pod 会怎样？"], "testing": ["强制把第二个 Pod 调度到另一节点，期望不能同时 Ready。事件应指向卷挂载或多挂失败。"]},
    {"id": "k8-15", "topic": "存储", "question": "Secret 放进环境变量和放进文件，测试风险有什么不同？", "answer": "环境变量更容易出现在进程列表、崩溃转储和错误日志里。文件可以设权限，但应用只要读出来再打印，风险一样。测试要断言日志和事件里没有明文，还要断言没有权限的账号不能 get 这个 Secret。", "followups": ["Secret 和 ConfigMap 在 RBAC 里是同一类资源吗？"], "testing": ["无 get secret 权限的账号应 403。打开调试日志的反例若打印明文，用例失败。"]},
    {"id": "k8-16", "topic": "调度", "question": "requests 和 limits 分别影响什么？", "answer": "requests 用来调度和计算利用率，limits 用来限制容器运行时最多能用多少。调度成功只说明节点当时有足够可分配资源，不代表进程不会因为 limit 被杀死。", "followups": ["Guaranteed、Burstable、BestEffort 由什么决定？"], "testing": ["请求大于集群可分配量应 Pending。limit 低于实际内存应出现 OOMKilled，且调度本身是成功的。"]},
    {"id": "k8-17", "topic": "调度", "question": "污点和容忍解决什么问题？", "answer": "污点让节点拒绝不配合的 Pod。NoSchedule 只影响新调度，NoExecute 还会驱逐已经在跑且没有对应容忍的 Pod。专用节点、有问题的节点都会用到它。", "followups": ["PreferNoSchedule 为什么不能当隔离保证？"], "testing": ["节点有 NoSchedule 且 Pod 无容忍时不应绑定。加上匹配的容忍后应只考虑这组节点。"]},
    {"id": "k8-18", "topic": "调度", "question": "Pod 一直 Pending，按什么顺序看？", "answer": "先看事件里是资源不足、亲和不满足、污点、还是卷的可用区。再看是否根本没有符合 nodeSelector 的节点。不要先重装应用。", "followups": ["配额不够和调度失败的报错一样吗？"], "testing": ["分别构造资源不足、污点和不存在的节点选择器，三条事件原因应能区分。"]},
    {"id": "k8-19", "topic": "弹性", "question": "HPA 的 CPU 利用率是相对谁计算的？", "answer": "相对容器的 CPU request，不是 limit，也不是节点容量。没有 request 时，这条指标无法按利用率计算。", "followups": ["指标服务挂了，副本数会立刻归零吗？"], "testing": ["固定 request，把进程 CPU 抬过目标，期望副本增加。去掉 request 后 HPA 应报无法计算，而不是随机扩容。"]},
    {"id": "k8-20", "topic": "弹性", "question": "副本数变多，为什么容量还是不够？", "answer": "HPA 改的是期望副本。新 Pod 还要调度、启动和就绪，端点增加后容量才真正增加。未就绪的副本不应被算进可用容量。", "followups": ["缩容时 PDB 会阻止什么，不会阻止什么？"], "testing": ["新版本探针失败时，期望副本可以上升，但就绪数和端点数不上升，压测成功率仍应判失败。"]},
    {"id": "k8-21", "topic": "权限", "question": "认证和授权在 Kubernetes 里怎么分开？", "answer": "认证确定调用者是哪个用户或 ServiceAccount。授权用 RBAC 检查它对哪个命名空间的哪类资源能否执行哪个动词。通过认证完全可能在授权时得到 403。", "followups": ["ServiceAccount 的令牌是在什么时候进容器的？"], "testing": ["有效身份访问不允许的动词应 403。无效 kubeconfig 应在认证阶段失败，两者状态码或消息要能分开。"]},
    {"id": "k8-22", "topic": "权限", "question": "RoleBinding 和 ClusterRoleBinding 的作用域有什么差别？", "answer": "RoleBinding 把权限给一个命名空间。ClusterRoleBinding 在整个集群生效。ClusterRole 也可以被 RoleBinding 引用，这时它只在该命名空间里生效。", "followups": ["能 list 命名空间里的 Pod，就能 list 节点吗？"], "testing": ["demo 命名空间的管理员访问另一个命名空间应失败。集群只读账号才能读节点。"]},
    {"id": "k8-23", "topic": "权限", "question": "为什么不能用集群管理员身份做租户验收？", "answer": "管理员几乎能过所有 API。租户缺陷在于他们自己的身份看不见、改不了或能看见别人的对象。验收账号必须是租户运行时真正使用的 ServiceAccount。", "followups": ["impersonate 和真正的令牌测试差在哪里？"], "testing": ["用租户账号创建、读取和删除自己的对象，并尝试读取其他租户的 Secret，后者必须失败。"]},
    {"id": "k8-24", "topic": "控制器", "question": "控制器为什么必须写成可以重入的？", "answer": "调和会因为变更、定时和重启反复发生。同一次创建如果绑定了新的随机名，重试就会产生重复的外部资源。应以对象 ID 为幂等键，先查再决定创建或更新。", "followups": ["informer 缓存落后于 API 时会怎样？"], "testing": ["对同一资源连续触发两次调和，外部系统只保留一份。控制器重启后数量仍不增加。"]},
    {"id": "k8-25", "topic": "控制器", "question": "finalizer 在删除流程里起什么作用？", "answer": "带 finalizer 的对象被删除时先进入正在删除，API 不会立刻清掉。控制器完成外部清理后再移除 finalizer，对象才真正消失。没有它，集群里的记录没了，外部负载均衡或磁盘可能还在。", "followups": ["finalizer 一直去不掉，对象会怎样？"], "testing": ["删除后立即查询，对象仍在且 deletionTimestamp 有值。外部资源清理完后对象消失。堵住控制器时对象应留下。"]},
    {"id": "k8-26", "topic": "控制器", "question": "spec 和 status 为什么要分开断言？", "answer": "spec 是用户要的，status 是控制器观察到的。只断言 spec 没变，不能证明外部系统已经完成。Ready 条件应为真，并且和外部探测一致。", "followups": ["条件是 True，外部系统实际失败，算什么缺陷？"], "testing": ["让外部创建返回冲突，status 应为失败条件并保留原因。修复后同一对象变为 Ready，不需要换名重建。"]},
    {"id": "k8-27", "topic": "测试", "question": "kind、envtest 和真实集群各适合测什么？", "answer": "envtest 适合控制器和 API 交互，不起完整节点。kind 或 k3d 有真实控制面和 kubelet，适合清单、探针和 Service。多节点网络、负载均衡和存储插件仍要在更接近目标的集群上验收。", "followups": ["在 kind 里通过的 NetworkPolicy，为什么到了另一个 CNI 会失效？"], "testing": ["控制器单测不拉镜像。清单测试在 kind 里等待条件。涉及真实 CSI 或 LB 的用例单独标记，不在没有插件的环境里算通过。"]},
    {"id": "k8-28", "topic": "测试", "question": "断言事件全文有什么问题？", "answer": "事件是给人看的消息，文案和顺序会变，也不是完整历史。稳定断言用容器等待原因、退出码、条件类型和端点数量。事件只作为失败时的附件。", "followups": ["事件默认保存多久？"], "testing": ["ImagePullBackOff 用 reason 断言。把事件消息改成包含额外单词时，用例仍通过。"]},
    {"id": "k8-29", "topic": "工作负载", "question": "DaemonSet 和把副本数设成节点数的 Deployment 一样吗？", "answer": "不一样。DaemonSet 会在新节点加入时自动补一份，并受节点选择器和污点影响。Deployment 的副本数不会跟着节点变化，也可能把多个副本调度到同一节点。", "followups": ["节点有 NoSchedule 污点时，DaemonSet 默认跑得上去吗？"], "testing": ["加入符合条件的节点后应出现新的 DaemonSet Pod。不符合节点选择器的节点上不应有。"]},
    {"id": "k8-30", "topic": "网络", "question": "无头 Service 用在什么场景？", "answer": "它不分配集群虚拟 IP，DNS 直接返回 Pod 地址。StatefulSet 用它给每个序号稳定的域名，客户端可以明确连到某一个副本。", "followups": ["无头 Service 还会做就绪过滤吗？"], "testing": ["解析序号 0 的域名应指向该 Pod。该 Pod 未就绪时，按集群版本核对 DNS 是否还返回它，不能假设和 ClusterIP 完全相同。"]},
    {"id": "k8-31", "topic": "弹性", "question": "PodDisruptionBudget 能防住探针重启吗？", "answer": "不能。PDB 约束的是自愿中断，例如排空节点。探针失败、OOM 和节点突然失联不是靠 PDB 拦住的。", "followups": ["minAvailable 等于副本数时，排空节点会怎样？"], "testing": ["排空节点应被 PDB 拖延或拒绝。同时杀掉容器的存活探针，容器仍应重启。"]},
    {"id": "k8-32", "topic": "架构", "question": "ResourceQuota 和 LimitRange 分别在什么时候生效？", "answer": "ResourceQuota 限制命名空间里的总量，例如 Pod 数、CPU 请求之和。LimitRange 给单个容器补默认请求或限制最大值。它们都在准入阶段作用，不是调度器才第一次看见。", "followups": ["配额够、节点不够，和配额不够，怎样区分？"], "testing": ["超过配额时创建请求被拒绝，集群里没有这个对象。配额内但节点资源不够时，对象存在且 Pod Pending。"]},
    {"id": "k8-33", "topic": "测试", "question": "共享测试集群怎样避免用例互相影响？", "answer": "每个用例或每次流水线使用独立命名空间，标签和名字带运行 ID。不修改节点、不改集群级 CRD、不使用默认命名空间里的固定名字。结束时删除命名空间，并检查 PVC 和外部负载均衡是否残留。", "followups": ["命名空间删除卡住时先看什么？"], "testing": ["并行跑两套同名应用在不同命名空间，Service 不应串流量。结束后集群里不再有该运行 ID 的命名空间。"]},
    {"id": "k8-34", "topic": "控制器", "question": "自定义资源校验应该放在哪一层？", "answer": "结构上能用 OpenAPI 校验的放进 CRD，例如枚举和必填。需要看其他对象或外部系统的规则放在准入或控制器里，并写进 status。只在文档里要求、API 却接受非法值，测试应判失败。", "followups": ["CRD 更新后，旧对象什么时候被重新校验？"], "testing": ["非法枚举在创建时被拒绝。合法对象加上外部依赖缺失时，对象能创建，但 status 为未就绪并给出原因。"]}
  ],
  "labs": [
    {"tag": "探针", "title": "分开断言重启和端点", "desc": "就绪失败时，重启次数应保持，Service 端点应减少。", "cmd": "kubectl get endpoints api -n demo", "lang": "shell", "code": "kubectl get pod -n demo -l app=api \\\n  -o jsonpath='{.items[0].status.containerStatuses[0].restartCount}'"},
    {"tag": "权限", "title": "用运行时身份而不是管理员验收", "desc": "can-i 只能作初筛，关键动作还要用这个身份真的打一次 API。", "cmd": "kubectl auth can-i get secrets -n demo --as system:serviceaccount:demo:runner", "lang": "shell", "code": "kubectl get secret app-config -n demo \\\n  --as system:serviceaccount:demo:runner"},
    {"tag": "存储", "title": "确认重建后数据还在", "desc": "只对 PVC 或 StatefulSet 的卷做这个断言，emptyDir 应该丢。", "cmd": "kubectl delete pod api-0 -n demo", "lang": "shell", "code": "kubectl exec -n demo api-0 -- cat /data/marker"},
    {"tag": "排障", "title": "先收集原因再看日志", "desc": "reason 和退出码比一整段事件文案稳定。", "cmd": "kubectl describe pod -n demo -l app=api", "lang": "shell", "code": "kubectl get pod -n demo -l app=api -o jsonpath=\\\n'{range .items[*]}{.metadata.name}{\" \"}{.status.containerStatuses[*].state.waiting.reason}{\"\\n\"}{end}'"}
  ],
  "sources": [
    {"title": "Kubernetes 文档", "url": "https://kubernetes.io/docs/"},
    {"title": "Pod 生命周期", "url": "https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/"},
    {"title": "Service", "url": "https://kubernetes.io/docs/concepts/services-networking/service/"},
    {"title": "RBAC", "url": "https://kubernetes.io/docs/reference/access-authn-authz/rbac/"},
    {"title": "NetworkPolicy", "url": "https://kubernetes.io/docs/concepts/services-networking/network-policies/"},
    {"title": "Operator 模式", "url": "https://kubernetes.io/docs/concepts/extend-kubernetes/operator/"}
  ]
};
