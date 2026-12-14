window.MODULE_DATA = {
  "meta": {
    "id": "docker",
    "title": "Docker",
    "mark": "DK",
    "kicker": "CONTAINER FOUNDATION",
    "eyebrow": "DOCKER FOR TEST ENGINEERS",
    "headline": "把容器学成可核对的运行边界",
    "summary": "镜像、隔离、网络、存储和编排，都按测试开发的口径来记：对象是什么、状态怎么变、失败时去哪一层查。例子保持通用，不绑定某一套内部平台。",
    "updated": "2026-12",
    "highlights": [
      {"tag": "01", "title": "层和可写层分开", "text": "镜像层只读。容器改动落在可写层。删文件不会让已有镜像层变小，构建缓存按指令顺序失效。"},
      {"tag": "02", "title": "隔离不是安全承诺", "text": "Namespace 改视图，Cgroup 限资源。非 root、只读根、capabilities、seccomp 和网络策略要一起看，不能说“进了容器就安全”。"},
      {"tag": "03", "title": "测试环境要可复现", "text": "固定镜像 digest，用健康检查等待就绪，断言端口、数据和退出码，而不是只看容器处于 running。"}
    ]
  },
  "lessons": [
    {
      "id": "layers",
      "title": "镜像分层与写时复制",
      "one": "镜像是一组只读层，容器在上面加一层可写层。",
      "principle": "Dockerfile 的每一条会生成新层的指令都会提交一个只读层。运行时常用 overlay2：下层只读，容器写入时把文件复制到上层再改，这就是写时复制。镜像 ID 由层内容和配置决定，同一构建在不同机器上应得到可核对的 digest。docker history 能看到每层的指令和大小，但看不到已删除文件曾经占过的空间是否还留在下层。",
      "flow": ["Dockerfile 指令", "提交只读层", "overlay2 合并视图", "容器可写层"],
      "pitfalls": ["在后面的层里 rm 大文件，下层仍然占空间", "改了靠前的指令，后面的构建缓存全部失效", "容器里改过的文件不会回写到镜像，除非 commit 或重新构建", "latest 标签会移动，digest 才标识一次具体内容"],
      "testView": "准备一个会在中间层下载大文件、最后一层删除它的 Dockerfile，对比 docker history 与镜像实际体积。再改第一层基础镜像的一行，确认后续层缓存未命中。用 digest 而不是标签做回归基线。",
      "lang": "Dockerfile",
      "code": "FROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY src ./src\nUSER 65534\nCMD [\"python\", \"-m\", \"src\"]"
    },
    {
      "id": "isolate",
      "title": "Namespace、Cgroup 与安全边界",
      "one": "容器默认隔离的是视图和配额，不是完整的安全沙箱。",
      "principle": "Linux Namespace 让容器看到自己的进程、网络、挂载、主机名和进程间通信空间。Cgroup（现在常见 v2）限制 CPU、内存、PID 数量等。真正缩小攻击面还要靠非 root 用户、丢弃 capabilities、seccomp、只读根文件系统、user namespace，以及不把宿主机的 docker.sock 挂进去。共享 PID namespace 或 privileged 会把这些边界打穿。",
      "flow": ["创建 Namespace", "套上 Cgroup 配额", "应用 seccomp / capabilities", "以非 root 启动进程"],
      "pitfalls": ["内存限制触发的是 OOM kill，不一定是应用自己的异常栈", "--privileged 等于放弃大部分隔离", "挂载 docker.sock 等于把宿主机容器控制权交出去", "容器里的 root 仍可能是宿主机上的高权限用户，除非启用 user namespace"],
      "testView": "分别跑：超内存、超 PID、写只读根、监听特权端口、访问宿主机进程列表。预期要写清是退出码、OOMKilled 还是权限错误，不要只断言“容器挂了”。",
      "lang": "shell",
      "code": "docker run --rm --read-only --network none \\\n  --memory 128m --pids-limit 64 \\\n  --cap-drop ALL --user 65534:65534 \\\n  app:test python -m app"
    },
    {
      "id": "net",
      "title": "网络模式与端口发布",
      "one": "容器有自己的网络命名空间，端口发布是宿主机上的转发，不是进程直接占宿主机端口。",
      "principle": "默认 bridge 把容器接在 docker0 或用户自定义网桥上，容器之间要靠网络和端口通信。host 模式与宿主机共享网络命名空间，此时 -p 没有意义。none 没有外部接口。用户自定义 bridge 自带内嵌 DNS，可以用服务名互访；默认 docker0 上不能靠容器名解析。-p 80:8080 是在宿主机把 80 转到容器的 8080，容器内部访问 localhost 仍然是它自己。",
      "flow": ["选择网络模式", "分配地址与 DNS", "发布端口", "按服务名或地址访问"],
      "pitfalls": ["容器里 curl localhost 测不到宿主机上发布的端口", "host 网络下端口冲突直接发生在宿主机", "只有默认 bridge 时，容器名往往解析不了", "IPv6、防火墙和 rootless 模式会改变端口是否真的可达"],
      "testView": "用 compose 起两个服务，断言服务名互通、错误网络不通、宿主机映射端口返回预期状态码。再加一个用例：应用只监听 127.0.0.1 时，-p 发布后宿主机仍然访问不到。",
      "lang": "shell",
      "code": "docker network create demo\ndocker run -d --name api --network demo -p 8080:8080 api:test\ndocker run --rm --network demo curlimages/curl http://api:8080/health"
    },
    {
      "id": "volume",
      "title": "Volume、绑定挂载与 tmpfs",
      "one": "容器可写层会随容器删除消失，要留下来的数据必须放在卷或绑定挂载上。",
      "principle": "命名 volume 由 Docker 管理，适合数据库和缓存目录。绑定挂载把宿主机路径直接映进容器，适合本地源码，也最容易把宿主机权限和路径泄漏进测试。tmpfs 只活在内存里。挂载会盖住镜像里同路径的文件。文件属主看的是数字 UID/GID，容器里的用户名对不齐就会变成 Permission denied。",
      "flow": ["决定数据要不要活过容器", "选择 volume / bind / tmpfs", "对齐 UID 与读写权限", "删除容器后核对数据"],
      "pitfalls": ["docker rm 会删可写层，不会删命名 volume", "绑定挂载把宿主机文件暴露给容器进程", ":ro 只限制这一次挂载，不限制容器里的其他写入路径", "先 COPY 进镜像、再在同一路径挂空卷，会把镜像里的初始文件盖住"],
      "testView": "写一条数据，删容器再起，volume 应还在，可写层应消失。用非 root 用户写挂载点，覆盖错误 UID 的失败用例。只读挂载尝试写入，断言 EROFS，同时确认别的路径仍可写。",
      "lang": "shell",
      "code": "docker volume create demo-data\ndocker run --rm -v demo-data:/data --user 65534:65534 app:test\ndocker run --rm -v demo-data:/data:ro app:test"
    },
    {
      "id": "dockerfile",
      "title": "Dockerfile、缓存与多阶段构建",
      "one": "指令顺序决定缓存命中，多阶段构建决定最终镜像里留下什么。",
      "principle": "把变化少的依赖文件放在前面，把经常改的源码放在后面，缓存才有用。BuildKit 下可以用 cache mount 加速包管理器，且不会把缓存目录打进最终层。多阶段构建在 builder 阶段编译，最终阶段只 COPY 产物。ENTRYPOINT 是固定可执行文件，CMD 是默认参数，运行时给的参数会替换 CMD 而不是 ENTRYPOINT，除非用 --entrypoint。ARG 只在构建期可见，ENV 会留在最终镜像里。",
      "flow": ["依赖层", "源码层", "builder 编译", "最终阶段只复制产物"],
      "pitfalls": ["ENV 里写密钥会进镜像历史", "shell 形式的 CMD 不接收信号的方式和 exec 形式不同", "HEALTHCHECK 失败不会自动从编排里摘流量，那是编排层的事", ".dockerignore 漏掉 .git 和本地密钥会把它们 COPY 进去"],
      "testView": "连续构建两次，第二次应命中依赖层。改一行业务代码，不应重新安装全部依赖。检查最终镜像里没有编译器、没有 .git、没有构建期 ARG 里的令牌。用 docker inspect 核对 Entrypoint、Cmd 和 User。",
      "lang": "Dockerfile",
      "code": "FROM golang:1.23 AS build\nWORKDIR /src\nCOPY go.mod go.sum ./\nRUN go mod download\nCOPY . .\nRUN CGO_ENABLED=0 go build -o /out/app\n\nFROM gcr.io/distroless/static-debian12\nCOPY --from=build /out/app /app\nUSER 65532:65532\nENTRYPOINT [\"/app\"]"
    },
    {
      "id": "secure",
      "title": "瘦身、供应链与运行时安全",
      "one": "小镜像减少攻击面，但不等于没有漏洞；扫描结果要能对应到可复现的 digest。",
      "principle": "alpine 体积小，但 musl 和缺壳会让部分 glibc 程序、调试工具表现不同。distroless 没有 shell，排查要靠外部调试容器，而不是 docker exec 进包管理器。密钥一旦写进某层，后面删除也还在历史里，应使用构建密钥挂载或运行时注入。扫描工具报告的是已知 CVE 与包版本，要区分基础镜像、语言依赖和实际可利用路径。生产引用应固定 digest。",
      "flow": ["选基础镜像", "构建期不留密钥", "以非 root 运行", "按 digest 扫描并留报告"],
      "pitfalls": ["扫出高危 CVE 但进程根本没加载该库，仍要记录是否可接受", "用 :latest 做门禁，今天和明天不是同一份镜像", "在镜像里 curl | sh 安装工具，构建不可复现", "测试为了方便开 privileged，结果没测到真实权限边界"],
      "testView": "CI 里对同一 digest 跑漏洞扫描，新增高危且命中运行路径时失败。断言镜像配置 User 不是 root，没有 shell 时健康检查仍能由编排完成。准备一个把令牌写进 ENV 的反例，确认历史层里能被检出。",
      "lang": "shell",
      "code": "docker build --pull -t app:test .\ndigest=$(docker image inspect app:test --format '{{index .RepoDigests 0}}')\ntrivy image --exit-code 1 --severity HIGH,CRITICAL \"$digest\""
    },
    {
      "id": "compose",
      "title": "Compose 与本地依赖编排",
      "one": "Compose 负责把一组容器和网络、卷描述成一个本地环境，它不保证依赖已经能提供服务。",
      "principle": "depends_on 默认只保证启动顺序。要等数据库真正可连，需要 healthcheck 加上 depends_on.condition: service_healthy。compose.override.yml 适合本机端口和源码挂载，不应成为唯一的生产定义。profile 用来拆出可选的调试或压测服务。同一项目名会复用网络和卷，并行 CI 任务要改项目名，避免端口和数据打架。",
      "flow": ["声明服务与健康检查", "按条件等待依赖", "注入测试配置", "结束时选择是否清卷"],
      "pitfalls": ["depends_on 不等于 TCP 端口已经接受业务查询", "down 默认不一定删命名卷，测试数据会串到下一次", "本机 override 把镜像换成了源码挂载，CI 却在测另一份镜像", "固定宿主机端口让并行任务互相占用"],
      "testView": "依赖未就绪时被测服务应重试或快速失败，而不是连上一个空库就报成功。健康检查从失败变成功后，主服务才开始跑用例。两次测试之间用 down -v 或独立项目名，断言没有脏数据。",
      "lang": "yaml",
      "code": "services:\n  db:\n    image: postgres:16\n    healthcheck:\n      test: [\"CMD-SHELL\", \"pg_isready -U app\"]\n      interval: 2s\n      retries: 20\n  api:\n    image: app:test\n    depends_on:\n      db:\n        condition: service_healthy"
    },
    {
      "id": "runtime",
      "title": "OCI、containerd 与 runc",
      "one": "docker 命令是客户端。镜像格式、运行时和守护进程是三层不同的东西。",
      "principle": "OCI Image Spec 描述镜像怎么分层和配置，OCI Runtime Spec 描述容器进程怎么被创建。常见链路是 Docker / nerdctl 客户端，containerd 管镜像和容器生命周期，runc 或 crun 真正创建进程。Kubernetes 节点上通常不跑 Docker 引擎，而是 containerd 或其他 CRI 运行时。因此“本机 docker run 能起”不能推出“集群里用同样的参数就能起”。rootless 模式还会改变网络和挂载能力。",
      "flow": ["客户端发请求", "运行时拉镜像", "按 OCI 配置创建进程", "CRI 或引擎汇报状态"],
      "pitfalls": ["把 docker CLI 的行为当成 Kubernetes 的行为", "构建机有 BuildKit 缓存，干净 CI 上同一 Dockerfile 结果不同", "镜像能 pull 不代表运行用户有权限执行入口文件", "cgroup v1 和 v2 上内存统计口径不一样"],
      "testView": "在干净环境用锁定的 digest 构建并运行，记录引擎版本。分别验证：入口文件不可执行、缺动态库、非 root 无法绑定 80 端口。这些失败要在容器状态和日志里能区分开。",
      "lang": "shell",
      "code": "docker info --format '{{.Driver}} {{.CgroupVersion}} {{.ServerVersion}}'\ndocker image inspect app:test --format '{{.Os}}/{{.Architecture}} {{.Config.User}}'"
    },
    {
      "id": "testing",
      "title": "测试环境里的容器",
      "one": "容器适合提供依赖和固定运行环境。用例要等就绪、断言副作用，并在结束时收干净。",
      "principle": "Testcontainers 一类库在测试进程里启动真实依赖，比手写脚本更容易和用例生命周期绑在一起。等待策略应使用健康检查、日志标记或 HTTP，而不是固定 sleep。Ryuk 或等价的清理器负责清掉测试容器；CI 被杀掉时仍要确认没有残留。镜像用 digest 或内部仓库的不可变标签。容器测试覆盖的是集成行为，纯逻辑仍应留在不启容器的单测里。",
      "flow": ["启动依赖容器", "等待就绪", "跑用例并断言外部状态", "停止并删除容器与卷"],
      "pitfalls": ["sleep 在慢机器上不够，在快机器上又浪费", "复用容器让上一个用例的数据影响下一个", "只断言容器 running，没断言业务端口和数据", "把需要特权的测试写成默认路径，普通 CI 跑不了"],
      "testView": "一条成功路径，一条依赖超时，一条端口冲突或镜像拉取失败。超时用例必须在限定时间内失败并留下容器日志。并行套件使用不同项目名或随机端口。结束后宿主机上不应残留带测试标签的容器。",
      "lang": "python",
      "code": "from testcontainers.postgres import PostgresContainer\n\nwith PostgresContainer(\"postgres:16\") as pg:\n    pg.with_command(\"postgres -c max_connections=50\")\n    conn = connect(pg.get_connection_url())\n    assert conn.execute(\"select 1\").scalar() == 1"
    }
  ],
  "questions": [
    {"id": "dk-01", "topic": "镜像", "question": "镜像和容器有什么区别？", "answer": "镜像是只读的层加上启动配置，容器是镜像的一个运行实例，上面多了一层可写层和独立的进程、网络视图。删容器默认丢掉可写层，不会删掉镜像。", "followups": ["docker commit 和重新构建有什么差别？"], "testing": ["启动后在容器里写文件，删除容器再从同一镜像启动，文件应消失。"]},
    {"id": "dk-02", "topic": "镜像", "question": "为什么改 Dockerfile 靠前的一行，后面的缓存会全部失效？", "answer": "缓存键包含指令本身和它依赖的上一层。上一层变了，后面的指令即使文字相同也不能复用旧层。所以依赖安装要放在经常改动的源码复制之前。", "followups": ["COPY . . 放在 pip install 之前会怎样？"], "testing": ["连续构建两次应命中缓存；只改业务代码时，依赖安装层仍为 CACHED。"]},
    {"id": "dk-03", "topic": "镜像", "question": "在后面的层里删除大文件，镜像为什么还是很大？", "answer": "层是追加的。下层里的大文件仍然存在，新层只是在合并视图里把它隐藏。要变小，必须让这个文件从一开始就不要进入最终阶段，例如多阶段构建或不把缓存目录提交成层。", "followups": ["BuildKit 的 cache mount 为什么不占最终镜像？"], "testing": ["对比“下载后删除”和“多阶段只复制产物”的 docker history 与镜像大小。"]},
    {"id": "dk-04", "topic": "镜像", "question": "标签和 digest 在测试里该用哪个？", "answer": "标签会移动，digest 对应一次具体的清单和层。回归、扫描和缺陷复现都应记录 digest。标签可以给人看，但不能当唯一基线。", "followups": ["同一个标签在两台机器上 pull 到的内容可能不同吗？"], "testing": ["用错误 digest 拉取应失败；固定 digest 连续拉取，镜像 ID 保持一致。"]},
    {"id": "dk-05", "topic": "隔离", "question": "Namespace 和 Cgroup 各管什么？", "answer": "Namespace 隔离能看见的进程、网络、挂载、主机名和 IPC。Cgroup 限制 CPU、内存、IO 和进程数这类资源。一个负责视图，一个负责配额。", "followups": ["内存超限时容器状态里通常看到什么？"], "testing": ["把内存限制设到低于应用峰值，期望 OOMKilled，而不是业务自己返回 200。"]},
    {"id": "dk-06", "topic": "隔离", "question": "容器是不是一个安全沙箱？", "answer": "默认容器是进程隔离加资源限制，不是用来运行不可信代码的完整沙箱。privileged、挂载 docker.sock、共享宿主 PID 或关闭 seccomp 都会明显放大风险。不可信代码还需要更强的隔离，例如用户命名空间、只读根、系统调用过滤，甚至独立虚拟机。", "followups": ["为什么测试里不该默认加 --privileged？"], "testing": ["非特权容器尝试挂载新磁盘或修改宿主机 /etc，应失败并留下权限错误。"]},
    {"id": "dk-07", "topic": "隔离", "question": "容器里的 root 和宿主机 root 是一回事吗？", "answer": "没有 user namespace 时，容器内 UID 0 就是宿主机 UID 0，只是能力被 capabilities 削过。启用 user namespace 或指定普通 UID 后，容器里的 root 会映射成宿主机上的普通用户。", "followups": ["--user 65534 解决了哪一类问题，没解决哪一类？"], "testing": ["以非 root 运行，写入只读根和绑定低端口都应失败；需要写的目录单独授权。"]},
    {"id": "dk-08", "topic": "网络", "question": "bridge、host、none 怎么选？", "answer": "bridge 是独立网络栈，适合多数服务。host 与宿主机共享网络，少一层转发，但端口和防火墙直接撞在宿主机上。none 几乎没有网络，适合确认程序在无网时的行为。", "followups": ["host 模式下 -p 为什么没有效果？"], "testing": ["none 模式下访问外网应失败；host 模式下端口占用冲突应出现在宿主机。"]},
    {"id": "dk-09", "topic": "网络", "question": "-p 8080:80 实际做了什么？", "answer": "它在宿主机上把 8080 转发到容器网络命名空间里的 80。容器里的进程仍然监听自己的 80，容器访问 localhost:8080 不会打到这个映射。", "followups": ["应用只监听 127.0.0.1 时，端口发布会成功吗？"], "testing": ["从宿主机访问映射端口应通；从容器内访问 localhost 的映射端口应不通。监听地址改为 0.0.0.0 后宿主机才通。"]},
    {"id": "dk-10", "topic": "网络", "question": "为什么自定义网络里可以用容器名互访，默认 bridge 上往往不行？", "answer": "用户自定义 bridge 会启用内嵌 DNS。默认 docker0 网络主要靠旧的 /etc/hosts 链接方式，容器名解析不可靠。测试环境应显式建网络，不要依赖默认桥。", "followups": ["网络别名和容器名冲突时以哪个为准？"], "testing": ["同一自定义网络内用服务名请求成功；把调用方放到另一个网络应解析失败或连接失败。"]},
    {"id": "dk-11", "topic": "存储", "question": "绑定挂载、命名 volume、tmpfs 有什么差别？", "answer": "绑定挂载直接使用宿主机路径，适合源码。命名 volume 由引擎管理生命周期，适合数据。tmpfs 在内存里，容器停掉就没了，适合临时密钥或缓存。", "followups": ["匿名 volume 在容器删除后还在吗？"], "testing": ["三种挂载各写一个文件，重启容器、删除容器后分别检查文件是否还在。"]},
    {"id": "dk-12", "topic": "存储", "question": "删掉容器，数据库数据为什么有时还在？", "answer": "数据如果写在命名 volume 或绑定挂载上，就不在容器可写层里。docker rm 只删容器。compose down 默认也常常保留命名卷，需要 -v 才会一起删。", "followups": ["测试之间串数据，最先查什么？"], "testing": ["不带 -v 连续跑两次，第二轮能读到第一轮数据；加 -v 或换项目名后应为空库。"]},
    {"id": "dk-13", "topic": "存储", "question": "容器里 Permission denied，多半是权限模型的哪一层？", "answer": "先看进程 UID/GID 和挂载点的数字属主，而不是容器里显示的用户名。只读挂载、noexec、SELinux/AppArmor 标签也会表现为写失败。镜像里的用户名映射不到同一个 UID 时，绑定宿主机目录就会失败。", "followups": ["把目录 chmod 777 为什么不是好的测试修复？"], "testing": ["用错误 UID 启动应失败；修正属主或使用 tmpfs 后同一用例通过。日志要能看出是 EACCES 还是 EROFS。"]},
    {"id": "dk-14", "topic": "Dockerfile", "question": "ENTRYPOINT 和 CMD 怎么配合？", "answer": "ENTRYPOINT 是可执行文件，CMD 是默认参数。docker run 后面的参数替换 CMD。要替换可执行文件本身，需要 --entrypoint。都用 exec 形式（JSON 数组）时，应用才能直接收到信号。", "followups": ["shell 形式为什么会影响优雅退出？"], "testing": ["不传参数应走默认 CMD；传入参数后进程命令行应变化。发送 SIGTERM，exec 形式的主进程应收到信号。"]},
    {"id": "dk-15", "topic": "Dockerfile", "question": "多阶段构建解决什么问题？", "answer": "编译工具链留在前面的阶段，最终镜像只复制二进制或运行时文件。这样体积更小，也不会把编译器、源码包缓存和构建密钥一起发布出去。", "followups": ["最终阶段用 alpine，builder 用 glibc 镜像，会有什么兼容问题？"], "testing": ["最终镜像里不应存在 go、gcc 或源码目录。用错误的动态链接产物启动，应在日志里看到缺库而不是静默成功。"]},
    {"id": "dk-16", "topic": "Dockerfile", "question": "ARG 和 ENV 的差别是什么？", "answer": "ARG 只在构建过程中可用，不会自动变成运行时环境变量。ENV 会写进镜像配置，容器启动后还能读到，因此不适合放密钥。构建期密钥应使用 BuildKit 的 secret mount。", "followups": ["docker history 里能看到 ENV 吗？"], "testing": ["把令牌写成 ENV 的反例应被扫描或 history 检出；改成 secret mount 后最终配置里没有该值。"]},
    {"id": "dk-17", "topic": "Dockerfile", "question": "HEALTHCHECK 失败表示服务已经从负载均衡摘掉了吗？", "answer": "HEALTHCHECK 只让 Docker 把容器标成 unhealthy。谁来停止转发流量，取决于 Compose、编排或前面的探针。容器仍可能是 running。", "followups": ["starting 和 unhealthy 在测试里为什么要分开等？"], "testing": ["依赖未就绪时状态应为 unhealthy 或 starting；就绪后变为 healthy。主服务在 unhealthy 期间不应开始断言业务成功。"]},
    {"id": "dk-18", "topic": "安全", "question": "为什么 CI 不该部署或测试 :latest？", "answer": "latest 只是一个可移动指针。缺陷无法按同内容复现，扫描结论也会在下次构建时失效。应记录仓库、标签和 digest，测试与发布使用同一 digest。", "followups": ["内部仓库的版本标签就一定不可变吗？"], "testing": ["同一流水线先解析 digest 再部署；中途标签被覆盖时，已记录的 digest 运行结果不变。"]},
    {"id": "dk-19", "topic": "安全", "question": "漏洞扫描失败就一定不能发布吗？", "answer": "扫描给出的是已知 CVE 和组件版本，不是一次完整的利用证明。门禁应区分严重级别、是否在运行路径、是否有修复版本。高危且可被请求触发的问题应阻断，只存在于未打包工具里的问题可以记录豁免和到期时间。", "followups": ["基础镜像 CVE 和应用依赖 CVE 谁先升？"], "testing": ["注入一个已知高危依赖时期望流水线失败；移除该依赖后同一扫描通过。报告要留下 digest。"]},
    {"id": "dk-20", "topic": "安全", "question": "非 root 用户会破坏哪些常见测试镜像？", "answer": "监听 1024 以下端口、写 /root 或只读系统目录、以及以 root 安装的文件不给其他用户读执行权限时都会失败。测试镜像应在构建期就把权限改好，而不是运行时 sudo。", "followups": ["distroless 镜像里为什么不能 apt-get？"], "testing": ["USER 设为非 root 后跑健康检查和主要路径。故意把入口文件设成 700 且属主 root，应启动失败。"]},
    {"id": "dk-21", "topic": "Compose", "question": "depends_on 为什么经常让测试在数据库还没好时就失败？", "answer": "它默认只表示依赖容器已启动，不表示数据库已接受连接。要加健康检查，并使用 condition: service_healthy。应用自己也应有限次重试，避免一次竞态就失败。", "followups": ["健康检查写了 select 1，业务账号还没建好，算就绪吗？"], "testing": ["去掉健康检查，用例应稳定复现连接失败；加上条件等待后，同一用例通过。"]},
    {"id": "dk-22", "topic": "Compose", "question": "本机能跑、CI 不能跑，Compose 层先查什么？", "answer": "先对项目名、override 文件、宿主机端口、绑定挂载和镜像 digest。本机 override 常常把源码目录挂进去，CI 用的是构建产物。固定端口会在并行任务里冲突。", "followups": ["compose.override.yml 应不应该提交？"], "testing": ["在没有 override 的干净目录用同一份 compose 文件启动。并行两个项目名，端口都随机，两边应同时通过。"]},
    {"id": "dk-23", "topic": "Compose", "question": "Compose 和 Kubernetes 清单能互相代替吗？", "answer": "不能。Compose 描述的是单机引擎上的容器、网络和卷。Kubernetes 还有探针、Service、调度、权限和存储类。可以用 Compose 做本地依赖，但发布验收要以集群清单为准。", "followups": ["哪些字段最容易在迁移时丢？"], "testing": ["把同一服务的环境变量、端口、只读根和用户在两套描述里做差异检查，缺探针或资源限制时单独报出来。"]},
    {"id": "dk-24", "topic": "运行时", "question": "docker、containerd、runc 是什么关系？", "answer": "docker 是用户常用的客户端和引擎接口。containerd 负责镜像和容器生命周期。runc 按 OCI Runtime Spec 创建进程。Kubernetes 通常通过 CRI 对 containerd 说话，不经过 Docker 引擎。", "followups": ["本机 docker run 成功，为什么集群里还会启动失败？"], "testing": ["记录测试环境的引擎、cgroup 版本和运行时。缺库、错误架构、入口不可执行要各自有一条失败用例。"]},
    {"id": "dk-25", "topic": "运行时", "question": "OCI 镜像规范和运行时规范分别约束什么？", "answer": "镜像规范约束层、清单、配置和 digest。运行时规范约束根文件系统、进程参数、命名空间、钩子和资源限制如何被应用。镜像能被拉下来，只说明符合镜像规范的程度，不说明运行参数在每个集群里都合法。", "followups": ["多架构 manifest list 和单一镜像 digest 有什么差别？"], "testing": ["在错误 CPU 架构上运行应明确失败。锁定的是清单 digest 还是某一平台镜像 digest，要在报告里写清。"]},
    {"id": "dk-26", "topic": "测试", "question": "Testcontainers 适合放在哪一层测试？", "answer": "适合需要真实协议的集成测试，例如数据库迁移、队列或对象存储。纯函数和分支逻辑不要为了用容器而启动容器。一个模块里少量真实依赖，比每个单测都拉镜像更稳。", "followups": ["和事先在 CI 里起好的服务相比，好处是什么？"], "testing": ["用例结束容器退出。故意给错误镜像名，失败应出现在启动阶段而不是业务断言。"]},
    {"id": "dk-27", "topic": "测试", "question": "容器测试为什么会偶发失败？", "answer": "常见原因是固定 sleep、端口被占用、镜像拉取超时、上一次卷里的脏数据，以及健康检查比应用真实就绪更松。等待条件要绑定业务信号，资源要用独立项目名或随机端口。", "followups": ["复用容器加速测试，会牺牲什么？"], "testing": ["同一套件并行跑两份。注入慢启动依赖，断言在超时内失败且日志被收集，而不是一直等到任务被杀掉。"]},
    {"id": "dk-28", "topic": "测试", "question": "只检查容器状态是 running，为什么不够？", "answer": "running 只说明主进程还在。进程可能还在迁移数据库、监听了错误地址，或者健康检查已经失败。至少再核对就绪条件、一个真实请求，以及需要持久化时的外部数据。", "followups": ["退出码 0 的一次性容器和长期服务，断言有什么不同？"], "testing": ["迁移任务看退出码和库表；服务看健康接口。主进程空转但不监听端口的反例应失败。"]},
    {"id": "dk-29", "topic": "网络", "question": "容器访问宿主机服务，为什么 localhost 不行？", "answer": "容器的 localhost 是它自己的网络命名空间。要访问宿主机，需要宿主机在 bridge 上可达的地址、host.docker.internal 这一类别名，或 host 网络。这些别名在 Linux 引擎和桌面版上并不完全一样。", "followups": ["CI 是 Linux，本机是 Docker Desktop，会出现什么差异？"], "testing": ["在目标 CI 系统上显式配置宿主机地址并断言连通；不要把桌面版别名写死成唯一路径。"]},
    {"id": "dk-30", "topic": "隔离", "question": "只读根文件系统之后，应用崩溃了，先查哪里？", "answer": "应用通常还要写临时目录、缓存或套接字。只读根必须配上明确的可写 tmpfs 或 volume。崩溃日志里若是 EROFS，就把该路径改成挂载，而不是关掉只读。", "followups": ["只读根能防止容器改宿主机文件吗？"], "testing": ["只读根加上 /tmp 的 tmpfs 后主路径通过。去掉 tmpfs 应失败，并指出哪个路径被写。"]},
    {"id": "dk-31", "topic": "安全", "question": "构建日志里出现了密钥，镜像层里删掉就安全了吗？", "answer": "不安全。层、构建缓存和 CI 日志都可能留下副本。应轮换这个密钥，改用 secret mount 或运行时注入，并清理缓存。测试门禁要扫描历史和环境变量，而不是只扫最终文件系统的一个目录。", "followups": ["多阶段构建能自动抹掉前一阶段的密钥吗？"], "testing": ["反例：RUN 里 echo 密钥。扫描或 history 应失败。改成 secret mount 后，镜像配置和历史指令中都没有明文。"]},
    {"id": "dk-32", "topic": "测试", "question": "如何确认测试容器没有泄漏到共享 CI 机器上？", "answer": "给测试容器统一标签，结束时按标签删除容器、网络和卷。任务被取消时也要有收尾步骤。下一次任务开始前可以先断言带该标签的容器数量为零。", "followups": ["特权清理容器本身失败时怎么发现？"], "testing": ["中途杀掉测试进程，补跑清理后宿主机上不应再有该标签的容器和网络。"]}
  ],
  "labs": [
    {
      "tag": "构建",
      "title": "看缓存命中在哪一层断掉",
      "desc": "先构建两次，再只改源码文件，确认依赖层仍命中。",
      "cmd": "docker build -t app:test . && docker build -t app:test .",
      "lang": "Dockerfile",
      "code": "FROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY src ./src\nCMD [\"python\", \"-m\", \"src\"]"
    },
    {
      "tag": "隔离",
      "title": "用配额把 OOM 做成稳定用例",
      "desc": "限制内存后运行会撑爆内存的命令，断言容器不是正常退出。",
      "cmd": "docker run --rm --memory 32m app:test python -c \"b=bytearray(10**8)\"",
      "lang": "shell",
      "code": "docker inspect --format '{{.State.OOMKilled}} {{.State.ExitCode}}' <id>"
    },
    {
      "tag": "Compose",
      "title": "等依赖真正就绪",
      "desc": "健康检查通过之后，主服务才开始跑。",
      "cmd": "docker compose up --abort-on-container-exit --exit-code-from api",
      "lang": "yaml",
      "code": "services:\n  db:\n    image: postgres:16\n    healthcheck:\n      test: [\"CMD-SHELL\", \"pg_isready -U app\"]\n      interval: 2s\n      retries: 20\n  api:\n    image: app:test\n    depends_on:\n      db:\n        condition: service_healthy"
    },
    {
      "tag": "断言",
      "title": "发布端口不等于容器内 localhost",
      "desc": "从宿主机打映射端口，再在容器里打 localhost 的同一映射，两者结果应该不同。",
      "cmd": "curl -sf localhost:8080/health",
      "lang": "shell",
      "code": "docker run --rm --network container:api curlimages/curl http://127.0.0.1:8080/health"
    }
  ],
  "sources": [
    {"title": "Docker 文档：镜像、存储驱动与网络", "url": "https://docs.docker.com/"},
    {"title": "Dockerfile 参考", "url": "https://docs.docker.com/reference/dockerfile/"},
    {"title": "Compose 文件规范", "url": "https://docs.docker.com/compose/compose-file/"},
    {"title": "OCI Image Spec", "url": "https://github.com/opencontainers/image-spec"},
    {"title": "OCI Runtime Spec", "url": "https://github.com/opencontainers/runtime-spec"},
    {"title": "Testcontainers", "url": "https://testcontainers.com/"}
  ]
};
