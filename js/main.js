gsap.registerPlugin(ScrollTrigger);
const isInAppBrowser = /KAKAOTALK/i.test(navigator.userAgent);
const initialViewportHeight = Math.max(1, Math.min(window.innerHeight, document.documentElement.clientHeight || window.innerHeight));
if (isInAppBrowser) {
    document.documentElement.classList.add("is-inapp-browser");
    const unit = `${initialViewportHeight / 100}px`;
    document.documentElement.style.setProperty("--scroll-vh", unit);
    document.documentElement.style.setProperty("--scroll-svh", unit);
}
// 인앱 툴바가 움직이는 동안에는 고정 구간을 해체하고 다시 측정하지 않는다.
ScrollTrigger.config({
    ignoreMobileResize: true,
    autoRefreshEvents: isInAppBrowser ? "DOMContentLoaded,load" : "visibilitychange,DOMContentLoaded,load,resize"
});

function sceneViewportHeight() {
    return isInAppBrowser ? initialViewportHeight : window.innerHeight;
}

if (isInAppBrowser) {
    const resume = () => requestAnimationFrame(() => {
        ScrollTrigger.update();
        mobileScrollDraw?.schedule();
    });
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) resume(); });
}

// 01. 공통 설정과 계산 함수
// ---------------------------------------------------------------------------
// 로드 순서: GSAP → ScrollTrigger → main.js
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function lerp(from, to, t) {
    return from + (to - from) * t;
}

// 일반 스크롤 등장 효과. 섹션별 거리·속도·시작점은 호출부에서 지정한다.
// 폼이나 링크에는 opacity를 사용해 화면 밖에서도 키보드 접근을 유지한다.
function revealOnScroll(targets, {
    trigger = targets,
    distance = 24,
    duration = 0.55,
    start = "top 92%",
    stagger,
    autoAlpha = false
} = {}) {
    if (reduceMotion) return;
    const opacity = autoAlpha ? "autoAlpha" : "opacity";
    return gsap.fromTo(targets, { [opacity]: 0, y: distance }, {
        [opacity]: 1,
        y: 0,
        duration,
        ...(stagger === undefined ? {} : { stagger }),
        ease: "power2.out",
        scrollTrigger: {
            trigger,
            start,
            toggleActions: "play none none reverse"
        }
    });
}

// 메뉴별 이동 방식을 지정한다. 새 탭·수정 키 동작은 유지한다.
function bindSectionLinks(links, findTarget, { behavior = reduceMotion ? "instant" : "smooth" } = {}) {
    links.forEach((link, index) => {
        link.addEventListener("click", event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const target = findTarget(link, index);
            if (!target) return;
            event.preventDefault();
            target.scrollIntoView({ behavior, block: "start" });
            if (behavior === "instant") ScrollTrigger.update();
            if (window.location.hash !== link.hash) history.pushState(null, "", link.hash);
        });
    });
}

// 고정 목차: 섹션 이동과 현재 위치 표시
function initSectionNavigation() {
    const nav = document.querySelector(".section-nav");
    if (!nav) return;
    const toggle = nav.querySelector(".section-nav__toggle");
    const panel = nav.querySelector(".section-nav__panel");
    const links = [...nav.querySelectorAll('a[href^="#"]')];
    const targets = links.map(link => document.getElementById(link.hash.slice(1)));
    const compact = window.matchMedia("(max-width: 1199px), (hover: none) and (pointer: coarse)");
    let bounds = [];
    let pageHeight = 0;
    let frame = 0;
    let activeIndex = -1;

    const setOpen = (open, restoreFocus = false) => {
        const expanded = !compact.matches || open;
        nav.classList.toggle("is-open", expanded);
        toggle.setAttribute("aria-expanded", String(expanded));
        panel.inert = !expanded;
        panel.setAttribute("aria-hidden", String(!expanded));
        if (restoreFocus) toggle.focus({ preventScroll: true });
        if (expanded && compact.matches && activeIndex >= 0) {
            panel.scrollTop = Math.max(0, links[activeIndex].offsetTop - panel.clientHeight / 2);
        }
    };
    const update = () => {
        frame = 0;
        const line = window.scrollY + Math.min(window.innerHeight * 0.3, 200);
        let index = bounds.findIndex(bound => line >= bound.top && line < bound.bottom);
        if (window.scrollY + window.innerHeight >= pageHeight - 2) index = links.length - 1;
        if (index === activeIndex) return;
        activeIndex = index;
        links.forEach((link, linkIndex) => {
            if (linkIndex === index) link.setAttribute("aria-current", "location");
            else link.removeAttribute("aria-current");
        });
    };
    const schedule = () => {
        if (!frame) frame = requestAnimationFrame(update);
    };
    const measure = () => {
        // 섹션 위치는 배치가 바뀔 때 저장한다. 드로잉 중에는 다시 측정하지 않는다.
        bounds = targets.map(target => {
            if (!target) return { top: Infinity, bottom: Infinity };
            const rect = target.getBoundingClientRect();
            return { top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY };
        });
        pageHeight = document.documentElement.scrollHeight;
        schedule();
    };

    toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"));
    nav.addEventListener("keydown", event => {
        if (event.key === "Escape" && compact.matches) setOpen(false, true);
    });
    document.addEventListener("click", event => {
        if (compact.matches && !nav.contains(event.target)) setOpen(false);
    });
    bindSectionLinks(links, (_, index) => targets[index], { behavior: "instant" });
    links.forEach((link, index) => {
        link.addEventListener("click", event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            if (compact.matches) setOpen(false);
            const target = targets[index];
            if (target) {
                target.setAttribute("tabindex", "-1");
                target.focus({ preventScroll: true });
            }
        });
    });
    compact.addEventListener("change", () => {
        setOpen(false);
        measure();
    });
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    window.addEventListener("load", measure);
    ScrollTrigger.addEventListener("refresh", measure);
    setOpen(false);
    measure();
}

// 02. 첫 화면: 큰 그림 → PC, 100vh 소개, 기기 선택과 회전
// ---------------------------------------------------------------------------
function initHero() {
    const section = document.querySelector("#story");
    if (!section) return;
    const stage = section.querySelector(".preview-stage");
    const device = section.querySelector("#devicePreview");
    const body = device.querySelector(".preview-device__body");
    const hardware = device.querySelector(".preview-device__hardware");
    const content = device.querySelector(".preview-device__content");
    const buttons = [...section.querySelectorAll("[data-preview-device]")];
    const rotate = section.querySelector("#previewRotate");
    const mobileNotice = section.querySelector("#previewMobileNotice");
    const mobilePage = section.querySelector(".preview-mobile-home");
    const status = section.querySelector("#previewStatus");
    const video = section.querySelector("#screenVideo");
    const play = section.querySelector(".preview-play");
    const close = section.querySelector(".preview-close");
    const opening = section.querySelector(".story__opening");
    const openingScene = opening.querySelector(".opening-scene");
    const monitorScene = opening.querySelector(".opening-monitor-scene");
    const compactLayout = window.matchMedia("(max-width: 1199px), (hover: none) and (pointer: coarse)");
    const spacer = section.querySelector(".story__spacer");
    const preview = section.querySelector(".story__preview");
    const controls = section.querySelector(".preview-controls");
    const footer = section.querySelector(".preview-footer");
    const copyInner = section.querySelector(".story__copy-inner");
    const names = { desktop: "PC", tablet: "태블릿", mobile: "모바일" };
    // 태블릿의 선택 방향은 유지하고, 모바일은 세로 방향으로만 제공한다.
    const orientations = { desktop: "landscape", tablet: "landscape", mobile: "portrait" };
    let selected = "desktop";
    const openingState = { progress: reduceMotion ? 1 : 0 };
    let openingGeometry;
    let openingActive = !reduceMotion;
    // 세로 원본의 비율을 고정한 채 회전한다. 휴대폰 크기는 SVG viewBox와 같다.
    const models = {
        desktop: { width: 960, height: (960 - 26) / 1.6 + 40 },
        tablet: { width: 840, height: 1100 },
        mobile: { width: 749, height: 1506 }
    };
    const motion = { ...models.desktop, angle: 0, contentAngle: 0 };
    let deviceTransition;

    function measureOpening() {
        const origin = preview.getBoundingClientRect();
        const screen = device.querySelector(".preview-device__screen").getBoundingClientRect();
        openingGeometry = {
            full: { left: -origin.left, top: 0, width: document.documentElement.clientWidth, height: sceneViewportHeight() },
            target: { left: screen.left - origin.left, top: screen.top - origin.top, width: screen.width, height: screen.height }
        };
    }

    function paintOpening() {
        if (!openingGeometry) return;
        const p = openingState.progress;
        opening.hidden = p >= 0.999;
        const active = p < 0.99;
        if (active && (!openingActive || selected !== "desktop")) {
            selected = "desktop";
            closeVideo();
            renderDevice({ instant: true });
        }
        openingActive = active;
        const between = (start, end) => {
            const t = clamp((p - start) / (end - start), 0, 1);
            return t * t * (3 - 2 * t);
        };
        // 축소 → 화면 안에서 잠시 유지 → 소개 문구 순서로 진행한다.
        const shrink = between(0.06, 0.76);
        const reveal = between(0.86, 1);
        const { full, target } = openingGeometry;
        const width = lerp(full.width, target.width, shrink);
        const height = lerp(full.height, target.height, shrink);
        gsap.set(opening, {
            autoRound: false,
            position: "absolute",
            right: "auto",
            bottom: "auto",
            left: lerp(full.left, target.left, shrink),
            top: lerp(full.top, target.top, shrink),
            width,
            height,
            borderRadius: shrink * 5,
            autoAlpha: 1 - between(0.92, 1)
        });
        // 비율이 다른 모니터로 들어갈 때도 제목과 캐릭터가 따로 재배치되지 않는다.
        gsap.set(openingScene, {
            width: full.width,
            height: full.height,
            xPercent: -50,
            yPercent: -50,
            scale: Math.max(width / full.width, height / full.height),
            autoAlpha: compactLayout.matches ? 1 - between(0.06, 0.3) : 1
        });
        // 작은 화면에서는 글자 없는 장면으로 전환하고 세 캐릭터를 모니터 안에 모두 맞춘다.
        gsap.set(monitorScene, { autoAlpha: compactLayout.matches ? between(0.1, 0.34) : 0 });
        gsap.set(device, { autoAlpha: between(0.35, 0.76) });
        // 모니터에 정확히 맞춰진 뒤에만 본문과 하단 안내를 드러낸다. 역스크롤도 같은 순서를 따른다.
        gsap.set(copyInner, { autoAlpha: reveal, y: (1 - reveal) * 24 });
        gsap.set([controls, footer], { autoAlpha: reveal });
        controls.inert = active;
        footer.inert = active;
        device.inert = active;
    }

    const closeVideo = (restoreFocus = false) => {
        video.pause();
        video.hidden = selected !== "tablet";
        close.hidden = true;
        play.hidden = selected !== "desktop";
        if (restoreFocus && !play.hidden) play.focus({ preventScroll: true });
    };
    const openVideo = (focus = false) => {
        if (selected === "mobile") return;
        video.hidden = false;
        play.hidden = true;
        close.hidden = selected !== "desktop";
        if (focus) video.focus({ preventScroll: true });
        video.play()?.catch(() => {});
    };
    function paintHardware() {
        const desktop = selected === "desktop";
        const mobile = selected === "mobile";
        const angle = motion.angle * Math.PI / 180;
        const contentAngle = motion.contentAngle * Math.PI / 180;
        const cos = Math.abs(Math.cos(angle));
        const sin = Math.abs(Math.sin(angle));
        const outerHeight = motion.height + (desktop ? 45 : 0);
        const boundsWidth = motion.width * cos + outerHeight * sin;
        const boundsHeight = motion.width * sin + outerHeight * cos;
        // 대각선으로 도는 중에도 잘리지 않도록 실제 회전 경계 안에서 크기를 맞춘다.
        const scale = Math.min(stage.clientWidth * 0.95 / boundsWidth, stage.clientHeight * 0.95 / boundsHeight);
        // CSS의 PC 12px·태블릿 22px 베젤과 1px 테두리를 반영한다.
        const horizontalBorder = desktop ? 26 : 46;
        const verticalBorder = desktop ? 40 : 46;
        const screenWidth = mobile ? motion.width * 0.896 : motion.width - horizontalBorder;
        const screenHeight = mobile ? motion.height * 0.9585 : motion.height - verticalBorder;
        const contentCos = Math.abs(Math.cos(contentAngle));
        const contentSin = Math.abs(Math.sin(contentAngle));
        const logicalWidth = screenWidth * contentCos + screenHeight * contentSin;
        const logicalHeight = screenWidth * contentSin + screenHeight * contentCos;

        gsap.set(device, { autoRound: false, width: boundsWidth * scale, height: boundsHeight * scale, rotation: 0 });
        gsap.set(hardware, { autoRound: false, width: motion.width, height: outerHeight, xPercent: -50, yPercent: -50, rotation: motion.angle, scale });
        gsap.set(body, { autoRound: false, height: motion.height });
        // 화면은 기기보다 조금 늦게 따라 돌고, 끝에서는 새 방향에 똑바로 정렬된다.
        // 역배율을 적용해 콘텐츠 글자와 컨테이너 쿼리는 화면에 보이는 크기를 기준으로 계산한다.
        gsap.set(content, {
            autoRound: false,
            width: logicalWidth * scale,
            height: logicalHeight * scale,
            xPercent: -50,
            yPercent: -50,
            rotation: -motion.contentAngle,
            scale: 1 / scale,
            "--preview-safe-top": (mobile ? 20 * contentCos : 0) + "px"
        });
    }

    const renderDevice = ({ instant = false, rotating = false } = {}) => {
        const orientation = selected === "mobile" ? "portrait" : orientations[selected];
        const desktop = selected === "desktop";
        const portrait = orientation === "portrait";
        const angle = desktop || portrait ? 0 : -90;
        const model = models[selected];
        const label = names[selected] + (desktop ? "" : portrait ? " · 세로 모드" : " · 가로 모드");
        device.dataset.device = selected;
        device.dataset.orientation = orientation;
        device.setAttribute("aria-label", label + "로 보는 리틀팍스");
        buttons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.previewDevice === selected)));
        rotate.hidden = selected !== "tablet";
        mobileNotice.hidden = selected !== "mobile";
        if (selected === "mobile") device.setAttribute("aria-describedby", "previewMobileNotice previewStatus");
        else device.removeAttribute("aria-describedby");
        rotate.querySelector("span").textContent = portrait ? "가로로 회전" : "세로로 회전";
        rotate.setAttribute("aria-label", names[selected] + " 화면을 " + (portrait ? "가로" : "세로") + "로 회전");
        const caption = selected === "mobile" ? "화면 안에서 위아래로 스크롤해 보세요." : label;
        status.classList.toggle("is-scroll-guide", selected === "mobile");
        if (status.textContent !== caption) status.textContent = caption;

        // 각도나 크기를 강제로 초기화하지 않는다. 연속 클릭도 현재 자세에서 이어 간다.
        deviceTransition?.kill();
        if (instant || reduceMotion) {
            Object.assign(motion, model, { angle, contentAngle: angle });
            paintHardware();
            measureOpening();
            return;
        }
        const duration = rotating ? 0.95 : 0.65;
        const delay = rotating ? 0.12 : 0.04;
        deviceTransition = gsap.timeline({
            onUpdate: paintHardware,
            onComplete: () => { paintHardware(); measureOpening(); }
        });
        deviceTransition.to(motion, { ...model, angle, duration, ease: "power2.inOut" }, 0);
        deviceTransition.to(motion, { contentAngle: angle, duration: duration - delay, ease: "power2.inOut" }, delay);
    };
    buttons.forEach(button => {
        button.addEventListener("click", () => {
            if (selected === button.dataset.previewDevice) return;
            selected = button.dataset.previewDevice;
            if (selected === "mobile") device.classList.remove("has-mobile-scrolled");
            closeVideo();
            renderDevice();
            // 태블릿의 기본 미리보기는 재생 중인 동화다. 버튼의 키보드 초점은 유지한다.
            if (selected === "tablet") openVideo();
        });
    });
    rotate.addEventListener("click", () => {
        if (selected !== "tablet") return;
        orientations[selected] = orientations[selected] === "portrait" ? "landscape" : "portrait";
        renderDevice({ rotating: true });
    });
    // 처음 스크롤하면 화면 안쪽의 안내는 숨기고, 아래 안내 문구는 남겨 둔다.
    mobilePage.addEventListener("scroll", () => {
        if (selected === "mobile" && mobilePage.scrollTop > 8) device.classList.add("has-mobile-scrolled");
    }, { passive: true });
    play.addEventListener("click", () => openVideo(true));
    close.addEventListener("click", () => {
        if (selected === "desktop") closeVideo(true);
    });
    device.addEventListener("keydown", event => {
        if (event.key === "Escape" && selected === "desktop" && !video.hidden) closeVideo(true);
    });
    // 프레임을 회전해도 글자와 영상은 똑바로 유지하고 콘텐츠 배치만 바뀐다.
    renderDevice({ instant: true });
    paintOpening();
    const resize = new ResizeObserver(() => {
        renderDevice({ instant: true });
        paintOpening();
    });
    resize.observe(stage);
    if (!reduceMotion) {
        gsap.to(openingState, {
            progress: 1,
            ease: "none",
            onUpdate: paintOpening,
            scrollTrigger: {
                id: "hero-opening",
                trigger: spacer,
                start: "top top",
                end: "bottom top",
                scrub: 0.35,
                onRefresh: () => {
                    renderDevice({ instant: true });
                    paintOpening();
                }
            }
        });
    }
    new IntersectionObserver(entries => {
        if (!entries[0].isIntersecting) closeVideo();
        else if (selected === "tablet" && !openingActive) openVideo();
    }).observe(section);
}

// 03. 교육 철학과 회원 인터뷰
// ---------------------------------------------------------------------------
// 이미지 축소 후 제목과 설명을 표시한다. 스크롤 구간은 end에서 조절.
function initPrinciplesIntro() {
    const section = document.querySelector("#principles");
    const sticky = document.querySelector(".principles__sticky");
    const visual = document.querySelector(".principles__visual");
    const backdrop = section?.querySelector(".principles__backdrop");
    const title = document.querySelector(".principles__title");
    const points = document.querySelector(".principles__points");
    if (!section || !sticky || !visual || !backdrop || !title || !points || reduceMotion) return;
    // 작은 화면에서는 큰 세로형 비주얼을 자연스럽게 읽도록 화면 고정과 축소를 생략한다.
    if (window.matchMedia("(max-width: 1199px), (hover: none) and (pointer: coarse)").matches) return;

    const smooth = (value) => value * value * (3 - 2 * value);

    function maxScale() {
        const width = visual.offsetWidth;
        if (!width) return 1;
        return document.documentElement.clientWidth / width;
    }

    function paint(progress) {
        const shrink = smooth(clamp(progress / 0.7, 0, 1));
        const reveal = smooth(clamp((progress - 0.55) / 0.4, 0, 1));
        const scale = lerp(maxScale(), 1, shrink);
        gsap.set(visual, { scale, transformOrigin: "50% 50%" });
        // 배경은 섹션 시작점에서 100vw × 100vh를 채우고, 그래픽의 원래 경계로 돌아온다.
        // 부모의 축소 배율을 보정해 내부 그림은 늘이지 않고 배경 높이만 따로 조절한다.
        const visualBounds = visual.getBoundingClientRect();
        const centerY = visualBounds.top - section.getBoundingClientRect().top + visualBounds.height / 2;
        gsap.set(backdrop, {
            autoRound: false,
            left: "50%",
            top: "50%",
            right: "auto",
            bottom: "auto",
            width: "100%",
            height: lerp(window.innerHeight / scale, visualBounds.height / scale, shrink),
            xPercent: -50,
            yPercent: -50,
            y: (window.innerHeight / 2 - centerY) / scale * (1 - shrink),
            borderRadius: visual.offsetWidth * 0.022 * shrink,
            borderColor: `rgba(228, 236, 242, ${shrink})`
        });
        gsap.set(title, {
            opacity: reveal,
            y: (1 - reveal) * -28,
        });
        gsap.set(points, {
            opacity: reveal,
            y: (1 - reveal) * 32,
            pointerEvents: reveal > 0.95 ? "auto" : "none",
        });
    }

    gsap.set([title, points], { pointerEvents: "none" });
    paint(0);

    ScrollTrigger.create({
        id: "principlesIntro",
        trigger: section,
        start: "top top",
        end: "+=100%",
        pin: true,
        anticipatePin: 1,
        scrub: true,
        onRefresh(self) {
            paint(self.progress);
        },
        onUpdate(self) {
            paint(self.progress);
        },
    });

    // 그래픽 높이는 CSS의 고정 비율로 확보하므로 내부 이미지 로딩과 관계없이 측정할 수 있다.
}

// 화면 폭에 맞춰 카드 간격과 순환 배치를 계산한다.
function initInterviews() {
    const compactLayout = window.matchMedia("(max-width: 1199px), (hover: none) and (pointer: coarse)");
    let refreshTimer;
    document.querySelectorAll(".interview").forEach((root) => {
        const cards = [...root.querySelectorAll(".interview__card")];
        const prev = root.querySelector(".interview__nav--prev");
        const next = root.querySelector(".interview__nav--next");
        const stage = root.querySelector(".interview__stage");
        const viewport = root.querySelector(".interview__viewport");
        if (!cards.length || !prev || !next) return;
        let index = cards.length <= 4 ? 0 : Math.floor((cards.length - 1) / 2);

        function fitCardHeights() {
            cards.forEach(card => { card.style.height = "auto"; });
            const height = Math.ceil(Math.max(...cards.map(card => card.offsetHeight)));
            cards.forEach(card => { card.style.height = `${height}px`; });
            const viewportHeight = `${Math.ceil(height * 1.04 + 64)}px`;
            if (viewport.style.height === viewportHeight) return;
            viewport.style.height = viewportHeight;
            clearTimeout(refreshTimer);
            refreshTimer = setTimeout(() => ScrollTrigger.refresh(), 50);
        }

        function paint() {
            const gap = 32;
            const fit = (root.clientWidth - 88 - gap * (cards.length - 1)) / cards.length;
            const spread = !compactLayout.matches && cards.length <= 4 && fit >= 260;
            if (spread) {
                const width = Math.min(460, fit);
                const step = width + gap;
                cards.forEach((card, i) => {
                    const visual = (i - index + cards.length) % cards.length;
                    const pos = visual - (cards.length - 1) / 2;
                    card.style.width = width + "px";
                    card.style.marginLeft = (-width / 2) + "px";
                    card.classList.remove("is-active");
                    card.style.transform = `translateX(${pos * step}px)`;
                    card.style.zIndex = "1";
                    card.style.opacity = "1";
                    card.style.visibility = "visible";
                });
                fitCardHeights();
                return;
            }
            // 넓은 화면에서 나란히 배치하며 지정한 크기를 지워 반응형 카드 폭으로 돌아간다.
            cards.forEach(card => {
                card.style.width = "";
                card.style.marginLeft = "";
            });
            fitCardHeights();
            const cardWidth = cards[0].offsetWidth;
            const compact = compactLayout.matches;
            const step = compact
                ? Math.min(cardWidth * 0.62, Math.max(0, (stage.clientWidth - cardWidth * 1.04) / 2))
                : cardWidth + 28;
            const room = root.clientWidth / 2 - cardWidth / 2 - 64;
            const limit = compact ? 1 : Math.max(0, Math.min(2, Math.floor(room / step)));
            cards.forEach((card, i) => {
                let offset = i - index;
                if (offset > cards.length / 2) offset -= cards.length;
                if (offset < -cards.length / 2) offset += cards.length;
                const far = Math.abs(offset) > limit;
                const active = offset === 0;
                card.classList.toggle("is-active", active);
                card.style.transform = `translateX(${offset * step}px) translateY(${compact && !active ? 14 : 0}px) scale(${active ? 1.04 : compact ? 0.9 : 0.96})`;
                card.style.zIndex = String(5 - Math.abs(offset));
                card.style.opacity = far ? "0" : compact && !active ? "0.82" : "1";
                card.style.visibility = far ? "hidden" : "visible";
            });
        }

        prev.addEventListener("click", () => {
            index = (index - 1 + cards.length) % cards.length;
            paint();
        });
        next.addEventListener("click", () => {
            index = (index + 1) % cards.length;
            paint();
        });
        cards.forEach((card, i) => {
            card.addEventListener("click", (event) => {
                if (event.target.closest("a")) return;
                index = i;
                paint();
            });
        });
        let measuredWidth = window.innerWidth;
        let resizeFrame = 0;
        window.addEventListener("resize", () => {
            if (measuredWidth === window.innerWidth) return;
            measuredWidth = window.innerWidth;
            if (!resizeFrame) resizeFrame = requestAnimationFrame(() => {
                resizeFrame = 0;
                paint();
            });
        });
        document.fonts?.ready.then(paint);
        paint();
    });
}

function initPrinciplesToggles() {
    const compactLayout = window.matchMedia("(max-width: 1199px), (hover: none) and (pointer: coarse)");
    const entries = [...document.querySelectorAll(".principles__toggle")].map(button => {
        const item = button.closest("li");
        return { button, item, panel: item.querySelector(".principles__panel") };
    });
    let refreshTimer;
    const setOpen = ({ button, item, panel }, open) => {
        item.classList.toggle("is-open", open);
        button.setAttribute("aria-expanded", String(open));
        panel.setAttribute("aria-hidden", String(!open));
        panel.inert = !open;
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => ScrollTrigger.refresh(), 300);
    };
    const applyLayout = () => {
        entries.forEach((entry, index) => {
            entry.button.disabled = !compactLayout.matches;
            setOpen(entry, !compactLayout.matches || index === 0);
        });
    };
    entries.forEach((entry, index) => {
        entry.button.addEventListener("click", () => {
            if (!compactLayout.matches) return;
            const open = !entry.item.classList.contains("is-open");
            entries.forEach(other => setOpen(other, other === entry && open));
        });
    });
    compactLayout.addEventListener("change", applyLayout);
    applyLayout();
}

// 04. 화면 크기 변경 시 스크롤 위치 복원
// ---------------------------------------------------------------------------
// 실제 너비가 바뀐 경우에만 배치를 재구성하고 이전 스크롤 위치를 복원한다.
function initResizeRestoration() {
    const resizeScrollKey = "onescroll-resize-y";
    let savedResize = null;
    try {
        savedResize = sessionStorage.getItem(resizeScrollKey);
        if (savedResize) sessionStorage.removeItem(resizeScrollKey);
    } catch { /* 저장소를 제한하는 웹뷰에서도 나머지 인터랙션은 초기화한다. */ }
    const resizeWidth = window.innerWidth;
    const breakpoints = [380, 400, 480, 599, 600, 700, 759, 800, 900, 1100, 1199];
    const widthChanged = () => {
        const width = window.innerWidth;
        return Math.abs(width - resizeWidth) >= 8 || breakpoints.some(point => (width <= point) !== (resizeWidth <= point));
    };
    const selectors = [...document.querySelectorAll('.section-nav a[href^="#"]')].map(link => link.hash);
    selectors.push(".scroll-draw-section", ".scroll-open");
    let ranges = [];
    let position = { y: window.scrollY };
    let resizeReloadTimer;
    const capturePosition = () => {
        if (widthChanged()) return;
        const y = window.scrollY;
        const current = ranges.find(range => y >= range.top && y < range.top + range.height);
        position = current
            ? { y, selector: current.selector, progress: clamp((y - current.top) / current.height, 0, 1) }
            : { y };
    };
    const measure = () => {
        if (widthChanged()) return;
        ranges = selectors.map(selector => {
            const target = document.querySelector(selector);
            if (!target) return { selector, top: Infinity, height: 0 };
            const rect = target.getBoundingClientRect();
            return { selector, top: rect.top + window.scrollY, height: rect.height };
        });
        capturePosition();
    };
    ScrollTrigger.addEventListener("refresh", measure);
    window.addEventListener("scroll", capturePosition, { passive: true });
    window.addEventListener("load", () => {
        measure();
        if (!savedResize) return;
        let saved;
        try { saved = JSON.parse(savedResize); }
        catch { saved = { y: Number(savedResize) || 0 }; }
        if (typeof saved === "number") saved = { y: saved };
        requestAnimationFrame(() => {
            ScrollTrigger.refresh();
            const target = selectors.includes(saved?.selector) ? document.querySelector(saved.selector) : null;
            const rect = target?.getBoundingClientRect();
            // 폭이 바뀌어 섹션 높이가 달라져도 읽던 섹션 안의 위치를 복원한다.
            const y = rect
                ? rect.top + window.scrollY + clamp(Number(saved.progress) || 0, 0, 1) * rect.height
                : Number(saved?.y) || 0;
            window.scrollTo(0, y);
            ScrollTrigger.update();
            measure();
        });
    });
    window.addEventListener("resize", () => {
        clearTimeout(resizeReloadTimer);
        if (!widthChanged()) return;
        resizeReloadTimer = setTimeout(() => {
            // 모바일 주소창·키보드로 높이만 달라질 때는 페이지를 재로딩하지 않는다.
            if (!widthChanged()) return;
            try { sessionStorage.setItem(resizeScrollKey, JSON.stringify(position)); }
            catch { /* 위치 저장이 불가능해도 새 폭에 맞는 배치는 재구성한다. */ }
            location.reload();
        }, isInAppBrowser ? 700 : 250);
    });
    measure();
}

// 05. 동화: 썸네일 → 구성 비율 → 단계표 → 주제 탐색
// ---------------------------------------------------------------------------
const stories = document.querySelector(".stories");
const storiesStage = document.querySelector(".stories-stage");
const storiesScroll = document.querySelector("#storiesScroll");
const STORIES_IRIS_END = 0.62;
let storiesTopicsOverflow = 0;
let storiesLevelsOverflow = 0;
let storiesLevelsHeight = 0;

// 갤러리는 등장 상태를 저장하고, 차트·단계표·주제는 스크롤 위치로 계산한다.
function initStories() {
    if (!stories || !storiesScroll) return;

    const storiesGallery = stories.querySelector(".stories-gallery");
    const storiesCopy = stories.querySelector(".stories-count");
    const storiesHint = stories.querySelector(".stories-count > span");
    const storiesChart = stories.querySelector(".stories-chart");
    const storiesLevels = stories.querySelector(".stories-levels");
    const storiesSegs = [...stories.querySelectorAll(".stories-seg")];
    const storiesTopics = stories.querySelector(".stories-topics");
    const compactTopics = window.matchMedia("(max-width: 1199px), (hover: none) and (pointer: coarse)").matches;
    const storiesSlotRoot = storiesTopics.querySelector(".stories-topics-slots");
    const STORIES_SLOT_COUNT = compactTopics ? (window.innerWidth < 600 ? 2 : 3) : 5;
    storiesSlotRoot.replaceChildren(...Array.from({ length: STORIES_SLOT_COUNT }, () => {
        const slot = document.createElement("div");
        slot.className = "stories-topics-slot";
        const frame = document.createElement("div");
        frame.className = "stories-slot-frame";
        if (compactTopics) {
            const cover = document.createElement("img");
            cover.className = "stories-topic-cover";
            cover.alt = "";
            cover.width = 184;
            cover.height = 123;
            frame.append(cover);
        }
        const label = document.createElement("p");
        label.className = "stories-in";
        slot.append(frame, label);
        return slot;
    }));
    let storiesTopicButtons = [];
    const storiesTopicName = storiesTopics.querySelector(".stories-topics-copy h3");
    const storiesTopicCount = storiesTopics.querySelector(".stories-topics-count b");
    const storiesTopicDesc = storiesTopics.querySelector(".stories-topics-desc");
    const storiesTopicLabels = [...storiesTopics.querySelectorAll(".stories-topics-slot p")];
    const storiesTopicCovers = [...storiesTopics.querySelectorAll(".stories-topic-cover")];
    const storiesTopicReveals = [...storiesTopics.querySelectorAll(".stories-in")];
    let storiesThumbs = [];
    let storiesPanelGeometry = null;
    let storiesPanelState = null;
    let storiesGalleryNear = false;
    const loadStoriesThumbnails = () => {
        storiesGalleryNear = true;
        storiesThumbs.forEach(thumb => {
            if (!thumb.getAttribute("src")) thumb.src = thumb.dataset.src;
        });
    };
    const galleryObserver = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        loadStoriesThumbnails();
        galleryObserver.disconnect();
    }, { rootMargin: `${sceneViewportHeight() * 2}px 0px` });
    galleryObserver.observe(storiesScroll);
    ScrollTrigger.addEventListener("refresh", () => {
        storiesPanelGeometry = null;
        storiesPanelState = null;
    });
    let storiesCast = [];
    let storiesTopicIndex = 0;
    let storiesTopicOffset = 0;
    let storiesTl = null;
    let storiesGalleryVisible = false;
    let switching = false;
    let storiesGalleryArmed = false;
    let storiesProgress = 0;
    let storiesTopicsRead = 0;
    let storiesLevelsRead = 0;
    const STORIES_LEVELS_END = 0.68;
    const STORIES_TOPICS_END = 0.9;

    // 제목(5,800편)이 보인 상태에서 휠 한 번 정도 내리면 썸네일이 나온다
    const STORIES_GALLERY_SCROLL = 40;

    function disarmStoriesGallery() {
        storiesGalleryArmed = false;
        storiesFollow();
    }

    function storiesScrolledIn(self) {
        return self.progress * (self.end - self.start);
    }

    // 빠른 스크롤은 등장 트윈을 기다리지 않고 썸네일을 제자리에 둔다
    function settleStoriesGallery() {
        if (storiesTl) storiesTl.kill();
        storiesGalleryVisible = true;
        switching = false;
        gsap.set(storiesCopy, { scale: 0.78 });
        storiesThumbs.forEach((thumb) => {
            gsap.set(thumb, {
                xPercent: -50,
                yPercent: -50,
                x: Number(thumb.dataset.x),
                y: Number(thumb.dataset.y),
                skewY: Number(thumb.dataset.skew),
                rotation: 0,
                scale: 1,
                opacity: 1
            });
        });
    }

    // 트윈이 끝나면 최신 목표 상태를 확인한다. 빠른 역방향 스크롤의 중복 실행 방지.
    function storiesFollow() {
        if (switching || storiesGalleryArmed === storiesGalleryVisible) return;
        if (storiesGalleryArmed) showStoriesGallery();
        else hideStoriesGallery();
    }

    // 썸네일 배치와 등장/퇴장
    // featured.jpg 원본 184x123 비율 그대로 둬야 잘리지 않는다
    const STORIES_RATIO = 184 / 123;
    const storiesIds = [
        ...range(11, 61), ...range(63, 87), ...range(97, 153), ...range(170, 183)
    ];

    function range(from, to) {
        return Array.from({ length: to - from + 1 }, (_, i) => from + i);
    }

    // 바깥 열일수록 크고 더 기울여 곡면처럼 보이게 한다. 같은 열은 같은 기울기라 서로 겹치지 않는다
    function layoutStoriesScreen() {
        storiesPanelGeometry = null;
        storiesPanelState = null;
        const vw = window.innerWidth;
        const vh = sceneViewportHeight();
        const gap = Math.max(8, vw * .006);
        const compact = window.matchMedia("(max-width: 1199px), (hover: none) and (pointer: coarse)").matches;
        // 주변을 채우는 곡면 배치는 유지하고, 작은 화면의 썸네일만 약 1.5배 키운다.
        const baseWidth = vw * (compact ? .18 : .118);
        const growth = .085;

        const columns = [{ col: 0, x: 0, w: baseWidth }];
        for (const side of [-1, 1]) {
            let edge = baseWidth / 2;
            for (let k = 1; edge < vw / 2; k++) {
                const w = baseWidth * (1 + growth * k);
                const x = edge + gap + w / 2;
                columns.push({ col: side * k, x: side * x, w });
                edge = x + w / 2;
            }
        }

        const holeW = storiesCopy.offsetWidth * .78 / 2 + vw * .025;
        const holeH = storiesCopy.offsetHeight * .78 / 2 + vh * .035;
        const cells = [];
        columns.forEach(({ col, x, w }) => {
            const h = w / STORIES_RATIO;
            const pitch = h + gap;
            const rows = Math.ceil((vh / 2 + h) / pitch);
            for (let row = -rows; row <= rows; row++) {
                const y = row * pitch;
                if (Math.abs(x) - w / 2 < holeW && Math.abs(y) - h / 2 < holeH) continue;
                if (Math.abs(y) - h / 2 > vh / 2) continue;
                cells.push({ col, x, y, w, h });
            }
        });
        cells.sort((a, b) => Math.hypot(a.x, a.y * 1.4) - Math.hypot(b.x, b.y * 1.4));

        if (storiesThumbs.length !== cells.length) {
            storiesGallery.replaceChildren();
            storiesThumbs = cells.map((_, index) => {
                const thumb = document.createElement("img");
                const id = storiesIds[index % storiesIds.length];
                thumb.className = "stories-thumb";
                thumb.alt = "";
                thumb.loading = "lazy";
                thumb.decoding = "async";
                thumb.fetchPriority = "low";
                thumb.dataset.src = `https://img.littlefox.co.kr/static/contents/series/FS${String(id).padStart(4, "0")}/featured.jpg`;
                if (storiesGalleryNear) thumb.src = thumb.dataset.src;
                storiesGallery.append(thumb);
                return thumb;
            });
        }

        cells.forEach((cell, index) => {
            const thumb = storiesThumbs[index];
            thumb.style.width = `${cell.w}px`;
            thumb.style.height = `${cell.h}px`;
            thumb.dataset.x = cell.x;
            thumb.dataset.y = cell.y;
            thumb.dataset.w = cell.w;
            thumb.dataset.h = cell.h;
            thumb.dataset.skew = Math.sign(cell.col) * Math.min(Math.abs(cell.col) * 1.8, 9);
            const ringW = holeW + baseWidth * .72;
            const ringH = holeH + baseWidth / STORIES_RATIO * .85;
            const besideText = Math.abs(cell.x) - cell.w / 2 < ringW && Math.abs(cell.y) - cell.h / 2 < ringH;
            const besideTable = Math.abs(cell.x) - cell.w / 2 < storiesLevels.offsetWidth / 2 + vw * .09
                && Math.abs(cell.y) - cell.h / 2 < storiesLevels.offsetHeight / 2 + vh * .07;
            thumb.dataset.inner = besideText ? "1" : "";
            thumb.dataset.wide = !besideText && besideTable ? "1" : "";
        });
    }

    function setStoriesChart(progress) {
        storiesSegs.forEach(seg => {
            const value = Number(seg.dataset.value) * progress;
            seg.style.width = `${value}%`;
            seg.querySelector("b").textContent = `${Math.round(value)}%`;
        });
    }

    function storiesChartT(progress) {
        const start = 0.18;
        const end = 0.34;
        return Math.min(1, Math.max(0, (progress - start) / (end - start)));
    }

    function storiesChartCoverThumbs() {
        const vw = window.innerWidth;
        const vh = sceneViewportHeight();
        const halfW = (storiesChart.offsetWidth || Math.min(vw * .72, 1180)) / 2 + vw * .04;
        const halfH = Math.max(vh * .28, storiesChart.offsetHeight / 2 + vh * .04);
        return storiesThumbs.filter(thumb => {
            if (thumb.dataset.inner === "1") return true;
            const x = Math.abs(Number(thumb.dataset.x));
            const y = Math.abs(Number(thumb.dataset.y));
            return x - Number(thumb.dataset.w) / 2 < halfW && y - Number(thumb.dataset.h) / 2 < halfH;
        });
    }

    function storiesChartPassThumbs(chartY, halfW, halfH) {
        return storiesThumbs.filter(thumb => {
            const dx = Math.abs(Number(thumb.dataset.x));
            const dy = Math.abs(Number(thumb.dataset.y) - chartY);
            return dx - Number(thumb.dataset.w) / 2 < halfW && dy - Number(thumb.dataset.h) / 2 < halfH;
        });
    }

    function storiesLevelsT(progress) {
        const start = 0.5;
        const end = STORIES_LEVELS_END;
        return Math.min(1, Math.max(0, (progress - start) / (end - start)));
    }

    function storiesTopicsT(progress) {
        const start = 0.72;
        const end = STORIES_TOPICS_END;
        return Math.min(1, Math.max(0, (progress - start) / (end - start)));
    }

    function storiesLevelsCoverThumbs() {
        const vw = window.innerWidth;
        const vh = sceneViewportHeight();
        const halfW = Math.min(vw * .92, 1380) / 2 + vw * .02;
        const halfH = vh * .46;
        return storiesThumbs.filter(thumb => {
            const x = Math.abs(Number(thumb.dataset.x));
            const y = Math.abs(Number(thumb.dataset.y));
            return x - Number(thumb.dataset.w) / 2 < halfW && y - Number(thumb.dataset.h) / 2 < halfH;
        });
    }

    function storiesCoverAmount(thumb, chartT, levelsT, chartCover, levelsCover) {
        return Math.max(chartCover.has(thumb) ? chartT : 0, levelsCover.has(thumb) ? levelsT : 0);
    }

    function storiesSideFlyThumbs(chartCover, levelsCover) {
        const side = storiesThumbs.filter(thumb => !chartCover.has(thumb) && !levelsCover.has(thumb));
        const pick = (list) => {
            if (!list.length) return [];
            const byY = [...list].sort((a, b) => Number(a.dataset.y) - Number(b.dataset.y));
            if (byY.length <= 2) return [byY[0]];
            const mid = byY[Math.floor((byY.length - 1) / 2)];
            return [byY[0], mid, byY[byY.length - 1]];
        };
        return [
            ...pick(side.filter(thumb => Number(thumb.dataset.x) < 0)),
            ...pick(side.filter(thumb => Number(thumb.dataset.x) > 0))
        ];
    }

    // 구간별 시작·끝: storiesChartT / storiesLevelsT / storiesTopicsT
    function paintStoriesPanels(chartT, levelsT, topicsT = 0, thumbs = true, exiting = false) {
        if (!storiesPanelGeometry) {
            const chartCover = new Set(storiesChartCoverThumbs());
            const levelsCover = new Set(storiesLevelsCoverThumbs());
            const vh = sceneViewportHeight();
            const vw = window.innerWidth;
            storiesPanelGeometry = {
                shift: stories.clientHeight || vh,
                chartCover, levelsCover,
                fly: new Set(storiesSideFlyThumbs(chartCover, levelsCover)),
                halfW: (storiesChart.offsetWidth || Math.min(vw * .72, 1180)) / 2 + vw * .03,
                halfH: (storiesChart.offsetHeight || vh * .34) / 2 + vh * .05
            };
        }
        const previous = storiesPanelState;
        const unchanged = previous && previous.chartT === chartT && previous.levelsT === levelsT && previous.topicsT === topicsT
            && previous.thumbs === thumbs && previous.exiting === exiting;
        const shift = storiesPanelGeometry.shift;
        const travel = chartT + levelsT + topicsT;
        const chartY = (1 - travel) * shift;
        const levelsY = (1 - levelsT - topicsT) * shift;
        const topicsY = (1 - topicsT) * shift;
        const levelsAlign = storiesLevelsOverflow > 0 ? (storiesLevelsHeight - shift) / 2 + 16 : 0;
        storiesPanelState = { chartT, levelsT, topicsT, thumbs, exiting, levelsRead: storiesLevelsRead, topicsRead: storiesTopicsRead };
        // 표와 주제를 읽는 동안에는 움직이는 본문만 갱신한다.
        if (unchanged) {
            if (previous.levelsRead !== storiesLevelsRead) gsap.set(storiesLevels, { y: levelsY + levelsAlign - storiesLevelsRead });
            if (previous.topicsRead !== storiesTopicsRead) gsap.set(storiesTopics, { y: topicsY - storiesTopicsRead });
            return;
        }
        const { chartCover, levelsCover, fly, halfW, halfH } = storiesPanelGeometry;
        const chartPass = new Set(chartT > 0.02 ? storiesChartPassThumbs(chartY, halfW, halfH) : []);
        const clearT = Math.min(1, topicsT * 1.7);
        gsap.set(storiesCopy, { y: -travel * shift, opacity: 1 });
        gsap.set(storiesChart, {
            xPercent: -50,
            yPercent: -50,
            x: 0,
            y: chartY,
            scale: 1,
            opacity: 1,
            visibility: Math.abs(chartY) < shift * 1.05 ? "visible" : "hidden"
        });
        gsap.set(storiesLevels, {
            xPercent: -50,
            yPercent: -50,
            x: 0,
            y: levelsY + levelsAlign - storiesLevelsRead,
            scale: 1,
            opacity: 1,
            visibility: levelsT > 0.001 && levelsY > -shift * 1.02 ? "visible" : "hidden"
        });
        const topicsVisible = topicsT > 0.001;
        gsap.set(storiesTopics, {
            y: topicsY - storiesTopicsRead,
            visibility: topicsVisible ? "visible" : "hidden"
        });
        gsap.set(storiesTopicReveals, { opacity: 1, y: 0 });
        // 주제가 보이기 시작하면 위치가 정렬되기 전에도 스와이프와 클릭을 허용한다.
        const ready = topicsVisible && !exiting;
        storiesTopics.classList.toggle("is-ready", ready);
        storiesTopics.setAttribute("aria-hidden", ready ? "false" : "true");
        const slots = topicsT > 0.001 && !compactTopics ? storiesEnsureCast() : [];
        // 등장·퇴장 중에는 주제 슬롯에서 쓰는 썸네일을 해제하지 않는다.
        if (topicsT <= 0.001 && !switching) storiesReleaseCast();
        if (!thumbs) return;
        storiesThumbs.forEach(thumb => {
            const castIndex = storiesCast.indexOf(thumb);
            if (castIndex >= 0 && slots[castIndex]) {
                const point = slots[castIndex];
                const homeX = Number(thumb.dataset.x);
                const homeY = Number(thumb.dataset.y);
                const homeW = Number(thumb.dataset.w);
                const homeH = Number(thumb.dataset.h);
                gsap.set(thumb, {
                    x: homeX + (point.x - homeX) * topicsT,
                    y: homeY + (point.y + topicsY - homeY) * topicsT,
                    width: homeW + (point.w - homeW) * topicsT,
                    height: homeH + (point.h - homeH) * topicsT,
                    skewY: Number(thumb.dataset.skew) * (1 - topicsT),
                    rotation: 0,
                    scale: 1,
                    opacity: 1,
                    borderRadius: 8 + 6 * topicsT,
                    zIndex: 8
                });
                return;
            }
            if (fly.has(thumb)) {
                const x = Number(thumb.dataset.x);
                const y = Number(thumb.dataset.y);
                const dir = Math.sign(x) || 1;
                const yDir = Math.sign(y) || -1;
                gsap.set(thumb, {
                    x: x + dir * levelsT * window.innerWidth * .62,
                    y: y + yDir * levelsT * sceneViewportHeight() * .48,
                    skewY: Number(thumb.dataset.skew) * (1 - levelsT),
                    rotation: dir * levelsT * 11,
                    opacity: 1 - clearT,
                    scale: 1
                });
                return;
            }
            if (!chartCover.has(thumb) && !levelsCover.has(thumb) && !chartPass.has(thumb)) {
                gsap.set(thumb, {
                    x: Number(thumb.dataset.x),
                    y: Number(thumb.dataset.y),
                    skewY: Number(thumb.dataset.skew),
                    rotation: 0,
                    opacity: 1 - clearT,
                    scale: 1
                });
                return;
            }
            const amount = Math.max(
                storiesCoverAmount(thumb, chartT, levelsT, chartCover, levelsCover),
                chartPass.has(thumb) ? 1 : 0,
                clearT
            );
            // 가려지는 카드도 제자리로 되돌려, 이전 단계에서 남은 위치 오차가 그대로 보이지 않게 한다
            gsap.set(thumb, {
                x: Number(thumb.dataset.x),
                y: Number(thumb.dataset.y),
                opacity: 1 - amount,
                scale: 1 - amount * 0.14,
                rotation: 0
            });
        });
        setStoriesChart(1);
    }

    function resetStories() {
        storiesGalleryVisible = false;
        storiesReleaseCast();
        layoutStoriesScreen();
        gsap.killTweensOf([storiesCopy, storiesHint, storiesChart, storiesLevels, storiesTopics, ...storiesTopicReveals, ...storiesThumbs]);
        gsap.set(storiesCopy, { y: 0, scale: 1, opacity: 1 });
        gsap.set(storiesChart, { opacity: 1, xPercent: -50, yPercent: -50, x: 0, y: sceneViewportHeight(), scale: 1, visibility: "hidden" });
        gsap.set(storiesLevels, { opacity: 1, xPercent: -50, yPercent: -50, x: 0, y: sceneViewportHeight(), scale: 1, visibility: "hidden" });
        gsap.set(storiesTopics, { visibility: "hidden" });
        gsap.set(storiesTopicReveals, { opacity: 0, y: 16 });
        storiesGallery.style.zIndex = "";
        storiesLevels.style.zIndex = "";
        storiesSlotCache = null;
        storiesTopics.classList.remove("is-ready");
        storiesTopics.scrollTop = 0;
        storiesTopics.setAttribute("aria-hidden", "true");
        setStoriesTopic(0);
        setStoriesChart(0);
        gsap.set(storiesHint, { opacity: 1, y: 0 });
        storiesThumbs.forEach(thumb => {
            thumb.style.zIndex = "";
            gsap.set(thumb, {
                xPercent: -50,
                yPercent: -50,
                x: Number(thumb.dataset.x) * .35,
                y: Number(thumb.dataset.y) * .35,
                width: Number(thumb.dataset.w),
                height: Number(thumb.dataset.h),
                skewY: 0,
                rotation: 0,
                scale: .4,
                opacity: 0,
                borderRadius: 8
            });
        });
    }

    function showStoriesGallery() {
        if (storiesGalleryVisible || switching) return;
        storiesGalleryVisible = true;
        switching = true;
        if (storiesTl) storiesTl.kill();

        storiesTl = gsap.timeline({
            onComplete: () => {
                switching = false;
                storiesFollow();
                if (storiesGalleryVisible) paintStoriesPanels(storiesChartT(storiesProgress), storiesLevelsT(storiesProgress), storiesTopicsT(storiesProgress));
            }
        });
        storiesTl
            .to(storiesCopy, { scale: .78, duration: 1.05, ease: "power3.inOut" }, 0)
            .to(storiesThumbs, {
                x: (_, thumb) => Number(thumb.dataset.x),
                y: (_, thumb) => Number(thumb.dataset.y),
                skewY: (_, thumb) => Number(thumb.dataset.skew),
                rotation: 0,
                scale: 1,
                opacity: 1,
                duration: .8,
                ease: "power3.out",
                stagger: { amount: .7 }
            }, .05);
    }

    function hideStoriesGallery() {
        if (!storiesGalleryVisible || switching) return;
        switching = true;
        if (storiesTl) storiesTl.kill();
        paintStoriesPanels(0, 0);

        storiesTl = gsap.timeline({
            onComplete: () => {
                storiesGalleryVisible = false;
                switching = false; storiesFollow();
            }
        });
        storiesTl
            .to(storiesThumbs, {
                x: (_, thumb) => Number(thumb.dataset.x) * .35,
                y: (_, thumb) => Number(thumb.dataset.y) * .35,
                skewY: 0,
                scale: .4,
                opacity: 0,
                duration: .5,
                ease: "power3.in",
                stagger: { amount: .35, from: "end" }
            })
            .to(storiesCopy, { scale: 1, duration: .55, ease: "power3.out" }, "-=.3");
    }

    // 소개 페이지 '동화 주제별 구성'의 편수, 작품, 썸네일
    const storiesTopicData = [
        { name: "세계명작", count: "1,542", lines: ["오래 사랑받아 온 이야기들을", "영어 동화로 만나보세요."], stories: [
            { title: "피터 래빗", src: "https://img.littlefox.co.kr/static/contents/series/FS0087/featured.jpg" },
            { title: "미녀와 야수", src: "https://img.littlefox.co.kr/static/contents/series/FS0176/featured.jpg" },
            { title: "벨벳 토끼", src: "https://img.littlefox.co.kr/static/contents/series/FS0126/featured.jpg" },
            { title: "버드나무에 부는 바람", src: "https://img.littlefox.co.kr/static/contents/series/FS0046/featured.jpg" },
            { title: "행복한 왕자", src: "https://img.littlefox.co.kr/static/contents/series/FS0181/featured.jpg" },
            { title: "홍길동전", src: "https://img.littlefox.co.kr/static/contents/series/FS0153/featured.jpg" },
            { title: "가벼운 공주", src: "https://img.littlefox.co.kr/static/contents/series/FS0113/featured.jpg" },
            { title: "엄지공주", src: "https://img.littlefox.co.kr/static/contents/series/FS0044/featured.jpg" },
            { title: "소원 들어주는 우물", src: "https://img.littlefox.co.kr/static/contents/series/FS0039/featured.jpg" },
            { title: "닥터 두리틀", src: "https://img.littlefox.co.kr/static/contents/series/FS0028/featured.jpg" },
            { title: "삼국지", src: "https://img.littlefox.co.kr/static/contents/series/FS0182/featured.jpg" },
            { title: "서유기", src: "https://img.littlefox.co.kr/static/contents/series/FS0078/featured.jpg" },
            { title: "이상한 나라의 앨리스", src: "https://img.littlefox.co.kr/static/contents/series/FS0106/featured.jpg" },
            { title: "정글북", src: "https://img.littlefox.co.kr/static/contents/series/FS0097/featured.jpg" },
            { title: "마법에 걸린 성", src: "https://img.littlefox.co.kr/static/contents/series/FS0069/featured.jpg" },
            { title: "걸리버 여행기", src: "https://img.littlefox.co.kr/static/contents/series/FS0041/featured.jpg" },
            { title: "플란더스의 개", src: "https://img.littlefox.co.kr/static/contents/series/FS0038/featured.jpg" },
            { title: "기찻길 옆 아이들", src: "https://img.littlefox.co.kr/static/contents/series/FS0030/featured.jpg" },
            { title: "피노키오", src: "https://img.littlefox.co.kr/static/contents/series/FS0029/featured.jpg" },
            { title: "하이디", src: "https://img.littlefox.co.kr/static/contents/series/FS0035/featured.jpg" },
            { title: "인어공주", src: "https://img.littlefox.co.kr/static/contents/series/FS0013/featured.jpg" },
            { title: "크리스마스 캐럴", src: "https://img.littlefox.co.kr/static/contents/series/FS0174/featured.jpg" },
            { title: "왕자와 거지", src: "https://img.littlefox.co.kr/static/contents/series/FS0152/featured.jpg" },
            { title: "소공자", src: "https://img.littlefox.co.kr/static/contents/series/FS0122/featured.jpg" },
            { title: "폴리아나", src: "https://img.littlefox.co.kr/static/contents/series/FS0116/featured.jpg" },
            { title: "키다리 아저씨", src: "https://img.littlefox.co.kr/static/contents/series/FS0103/featured.jpg" },
            { title: "피터 팬", src: "https://img.littlefox.co.kr/static/contents/series/FS0025/featured.jpg" },
            { title: "소공녀", src: "https://img.littlefox.co.kr/static/contents/series/FS0079/featured.jpg" },
            { title: "비밀의 화원", src: "https://img.littlefox.co.kr/static/contents/series/FS0051/featured.jpg" },
            { title: "블랙 뷰티", src: "https://img.littlefox.co.kr/static/contents/series/FS0049/featured.jpg" },
            { title: "오즈의 마법사", src: "https://img.littlefox.co.kr/static/contents/series/FS0031/featured.jpg" },
            { title: "톰 소여의 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0032/featured.jpg" },
            { title: "스위스의 로빈슨 가족", src: "https://img.littlefox.co.kr/static/contents/series/FS0072/featured.jpg" },
            { title: "80일간의 세계일주", src: "https://img.littlefox.co.kr/static/contents/series/FS0037/featured.jpg" },
            { title: "안데르센 & 다른 작가 동화", src: "https://img.littlefox.co.kr/static/contents/series/FS0132/featured.jpg" },
            { title: "작은 신사들", src: "https://img.littlefox.co.kr/static/contents/series/FS0108/featured.jpg" },
            { title: "허클베리 핀의 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0026/featured.jpg" },
            { title: "빨간 머리 앤", src: "https://img.littlefox.co.kr/static/contents/series/FS0033/featured.jpg" },
            { title: "보물섬", src: "https://img.littlefox.co.kr/static/contents/series/FS0043/featured.jpg" },
            { title: "작은 아씨들", src: "https://img.littlefox.co.kr/static/contents/series/FS0040/featured.jpg" },
            { title: "셜록 홈즈", src: "https://img.littlefox.co.kr/static/contents/series/FS0022/featured.jpg" },
            { title: "왕자와 거지", src: "https://img.littlefox.co.kr/static/contents/series/FS0015/featured.jpg" },
            { title: "올리버 트위스트", src: "https://img.littlefox.co.kr/static/contents/series/FS0058/featured.jpg" },
            { title: "늑대개 화이트팽", src: "https://img.littlefox.co.kr/static/contents/series/FS0082/featured.jpg" },
            { title: "오스카 와일드", src: "https://img.littlefox.co.kr/static/contents/series/FS0021/featured.jpg" },
            { title: "제인 에어", src: "https://img.littlefox.co.kr/static/contents/series/FS0061/featured.jpg" },
            { title: "괴도 루팡", src: "https://img.littlefox.co.kr/static/contents/series/FS0020/featured.jpg" },
            { title: "셰익스피어", src: "https://img.littlefox.co.kr/static/contents/series/FS0019/featured.jpg" },
            { title: "오페라의 유령", src: "https://img.littlefox.co.kr/static/contents/series/FS0115/featured.jpg" },
            { title: "레 미제라블", src: "https://img.littlefox.co.kr/static/contents/series/FS0076/featured.jpg" },
            { title: "위대한 유산", src: "https://img.littlefox.co.kr/static/contents/series/FS0052/featured.jpg" },
            { title: "그리스 신화", src: "https://img.littlefox.co.kr/static/contents/series/FS0017/featured.jpg" },
            { title: "해저 2만리", src: "https://img.littlefox.co.kr/static/contents/series/FS0068/featured.jpg" },
            { title: "오 헨리", src: "https://img.littlefox.co.kr/static/contents/series/FS0018/featured.jpg" },
            { title: "드라큘라", src: "https://img.littlefox.co.kr/static/contents/series/FS0016/featured.jpg" }
        ] },
        { name: "전래동화·공주", count: "296", lines: ["오래 전해 온 이야기와 공주 이야기를", "영어 동화로 만나보세요."], stories: [
            { title: "라푼젤", src: "https://img.littlefox.co.kr/static/contents/series/FS0125/featured.jpg" },
            { title: "장화 신은 고양이", src: "https://img.littlefox.co.kr/static/contents/series/FS0105/featured.jpg" },
            { title: "잭과 콩나무", src: "https://img.littlefox.co.kr/static/contents/series/FS0107/featured.jpg" },
            { title: "신데렐라", src: "https://img.littlefox.co.kr/static/contents/series/FS0100/featured.jpg" },
            { title: "백설공주와 일곱 난쟁이", src: "https://img.littlefox.co.kr/static/contents/series/FS0101/featured.jpg" },
            { title: "전래동화 1", src: "https://img.littlefox.co.kr/static/contents/series/FS0134/featured.jpg" },
            { title: "이솝우화", src: "https://img.littlefox.co.kr/static/contents/series/FS0131/featured.jpg" },
            { title: "알라딘", src: "https://img.littlefox.co.kr/static/contents/series/FS0045/featured.jpg" },
            { title: "로빈 후드의 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0099/featured.jpg" },
            { title: "전래동화 2", src: "https://img.littlefox.co.kr/static/contents/series/FS0135/featured.jpg" },
            { title: "미녀와 야수", src: "https://img.littlefox.co.kr/static/contents/series/FS0176/featured.jpg" },
            { title: "가벼운 공주", src: "https://img.littlefox.co.kr/static/contents/series/FS0113/featured.jpg" },
            { title: "엄지공주", src: "https://img.littlefox.co.kr/static/contents/series/FS0044/featured.jpg" },
            { title: "인어공주", src: "https://img.littlefox.co.kr/static/contents/series/FS0013/featured.jpg" }
        ] },
        { name: "판타지·공상과학", count: "1,200", lines: ["상상 속 세계와 신기한 과학을", "영어 동화로 만나보세요."], stories: [
            { title: "제인과 핍의 달콤한 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0179/featured.jpg" },
            { title: "옛날이야기 마법 헛간", src: "https://img.littlefox.co.kr/static/contents/series/FS0123/featured.jpg" },
            { title: "우주 순찰대", src: "https://img.littlefox.co.kr/static/contents/series/FS0104/featured.jpg" },
            { title: "매직 마커", src: "https://img.littlefox.co.kr/static/contents/series/FS0012/featured.jpg" },
            { title: "슈퍼히어로 로봇", src: "https://img.littlefox.co.kr/static/contents/series/FS0170/featured.jpg" },
            { title: "벨벳 토끼", src: "https://img.littlefox.co.kr/static/contents/series/FS0126/featured.jpg" },
            { title: "생일 요정", src: "https://img.littlefox.co.kr/static/contents/series/FS0114/featured.jpg" },
            { title: "마법사와 고양이", src: "https://img.littlefox.co.kr/static/contents/series/FS0083/featured.jpg" },
            { title: "대니의 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0034/featured.jpg" },
            { title: "소원 들어주는 우물", src: "https://img.littlefox.co.kr/static/contents/series/FS0039/featured.jpg" },
            { title: "이상한 나라의 앨리스", src: "https://img.littlefox.co.kr/static/contents/series/FS0106/featured.jpg" },
            { title: "마법에 걸린 성", src: "https://img.littlefox.co.kr/static/contents/series/FS0069/featured.jpg" },
            { title: "알라딘", src: "https://img.littlefox.co.kr/static/contents/series/FS0045/featured.jpg" },
            { title: "지구에 온 앨리", src: "https://img.littlefox.co.kr/static/contents/series/FS0117/featured.jpg" },
            { title: "몬스터 아카데미", src: "https://img.littlefox.co.kr/static/contents/series/FS0086/featured.jpg" },
            { title: "피터 팬", src: "https://img.littlefox.co.kr/static/contents/series/FS0025/featured.jpg" },
            { title: "오즈의 마법사", src: "https://img.littlefox.co.kr/static/contents/series/FS0031/featured.jpg" },
            { title: "레드 매직", src: "https://img.littlefox.co.kr/static/contents/series/FS0059/featured.jpg" },
            { title: "올림픽 챔피언", src: "https://img.littlefox.co.kr/static/contents/series/FS0077/featured.jpg" },
            { title: "해저 2만리", src: "https://img.littlefox.co.kr/static/contents/series/FS0068/featured.jpg" }
        ] },
        { name: "슈퍼히어로·모험", count: "1,033", lines: ["용감한 영웅과 신나는 모험을", "영어 동화로 만나보세요."], stories: [
            { title: "슈퍼히어로 로봇", src: "https://img.littlefox.co.kr/static/contents/series/FS0170/featured.jpg" },
            { title: "홍길동전", src: "https://img.littlefox.co.kr/static/contents/series/FS0153/featured.jpg" },
            { title: "로켓걸", src: "https://img.littlefox.co.kr/static/contents/series/FS0065/featured.jpg" },
            { title: "로켓걸의 갤럭시 스쿼드 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0120/featured.jpg" },
            { title: "서유기", src: "https://img.littlefox.co.kr/static/contents/series/FS0078/featured.jpg" },
            { title: "로켓걸의 서유기 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0110/featured.jpg" },
            { title: "코라의 나침반", src: "https://img.littlefox.co.kr/static/contents/series/FS0124/featured.jpg" },
            { title: "우주 순찰대", src: "https://img.littlefox.co.kr/static/contents/series/FS0104/featured.jpg" },
            { title: "서부로 가다", src: "https://img.littlefox.co.kr/static/contents/series/FS0173/featured.jpg" },
            { title: "대니의 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0034/featured.jpg" },
            { title: "삼국지", src: "https://img.littlefox.co.kr/static/contents/series/FS0182/featured.jpg" },
            { title: "데이지 두리틀", src: "https://img.littlefox.co.kr/static/contents/series/FS0175/featured.jpg" },
            { title: "걸리버 여행기", src: "https://img.littlefox.co.kr/static/contents/series/FS0041/featured.jpg" },
            { title: "피노키오", src: "https://img.littlefox.co.kr/static/contents/series/FS0029/featured.jpg" },
            { title: "로빈 후드의 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0099/featured.jpg" },
            { title: "톰 소여의 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0032/featured.jpg" },
            { title: "스위스의 로빈슨 가족", src: "https://img.littlefox.co.kr/static/contents/series/FS0072/featured.jpg" },
            { title: "80일간의 세계일주", src: "https://img.littlefox.co.kr/static/contents/series/FS0037/featured.jpg" },
            { title: "허클베리 핀의 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0026/featured.jpg" },
            { title: "보물섬", src: "https://img.littlefox.co.kr/static/contents/series/FS0043/featured.jpg" }
        ] },
        { name: "미스터리·탐정", count: "328", lines: ["수수께끼를 풀어 가는 이야기를", "영어 동화로 만나보세요."], stories: [
            { title: "몬스터 아카데미", src: "https://img.littlefox.co.kr/static/contents/series/FS0086/featured.jpg" },
            { title: "레모네이드 탐정단", src: "https://img.littlefox.co.kr/static/contents/series/FS0055/featured.jpg" },
            { title: "셜록 홈즈", src: "https://img.littlefox.co.kr/static/contents/series/FS0022/featured.jpg" },
            { title: "괴도 루팡", src: "https://img.littlefox.co.kr/static/contents/series/FS0020/featured.jpg" },
            { title: "오페라의 유령", src: "https://img.littlefox.co.kr/static/contents/series/FS0115/featured.jpg" },
            { title: "드라큘라", src: "https://img.littlefox.co.kr/static/contents/series/FS0016/featured.jpg" }
        ] },
        { name: "공룡·자동차·동물", count: "570", lines: ["좋아하는 공룡, 자동차, 동물을", "영어 동화로 만나보세요."], stories: [
            { title: "공룡 친구들", src: "https://img.littlefox.co.kr/static/contents/series/FS0102/featured.jpg" },
            { title: "공룡을 만나요", src: "https://img.littlefox.co.kr/static/contents/series/FS0177/featured.jpg" },
            { title: "타이어타운스쿨", src: "https://img.littlefox.co.kr/static/contents/series/FS0084/featured.jpg" },
            { title: "배트와 친구들", src: "https://img.littlefox.co.kr/static/contents/series/FS0056/featured.jpg" },
            { title: "코라의 나침반", src: "https://img.littlefox.co.kr/static/contents/series/FS0124/featured.jpg" },
            { title: "동물 친구들", src: "https://img.littlefox.co.kr/static/contents/series/FS0074/featured.jpg" },
            { title: "야생동물 대모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0180/featured.jpg" },
            { title: "닥터 두리틀", src: "https://img.littlefox.co.kr/static/contents/series/FS0028/featured.jpg" },
            { title: "정글북", src: "https://img.littlefox.co.kr/static/contents/series/FS0097/featured.jpg" },
            { title: "블랙 뷰티", src: "https://img.littlefox.co.kr/static/contents/series/FS0049/featured.jpg" },
            { title: "늑대개 화이트팽", src: "https://img.littlefox.co.kr/static/contents/series/FS0082/featured.jpg" },
            { title: "땅에 사는 동물", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00041/featured.jpg" },
            { title: "물에 사는 동물", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00042/featured.jpg" },
            { title: "곤충 & 기타", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00043/featured.jpg" }
        ] },
        { name: "가족·이웃·우정", count: "1,247", lines: ["가족과 친구 이야기를", "영어 동화로 만나보세요."], stories: [
            { title: "샘과 강아지 럭키", src: "https://img.littlefox.co.kr/static/contents/series/FS0014/featured.jpg" },
            { title: "개구쟁이 리키", src: "https://img.littlefox.co.kr/static/contents/series/FS0036/featured.jpg" },
            { title: "카터 패밀리", src: "https://img.littlefox.co.kr/static/contents/series/FS0067/featured.jpg" },
            { title: "하나의 앨범", src: "https://img.littlefox.co.kr/static/contents/series/FS0027/featured.jpg" },
            { title: "놀라운 발명가 이기", src: "https://img.littlefox.co.kr/static/contents/series/FS0066/featured.jpg" },
            { title: "윌로우크릭 쌍둥이", src: "https://img.littlefox.co.kr/static/contents/series/FS0048/featured.jpg" },
            { title: "기찻길 옆 아이들", src: "https://img.littlefox.co.kr/static/contents/series/FS0030/featured.jpg" },
            { title: "작은 신사들", src: "https://img.littlefox.co.kr/static/contents/series/FS0108/featured.jpg" },
            { title: "작은 아씨들", src: "https://img.littlefox.co.kr/static/contents/series/FS0040/featured.jpg" },
            { title: "가족", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00024/featured.jpg" },
            { title: "이웃", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00025/featured.jpg" },
            { title: "안전 & 기타", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00026/featured.jpg" },
            { title: "안녕 컵케이크!", src: "https://img.littlefox.co.kr/static/contents/series/FS0172/featured.jpg" },
            { title: "공룡 친구들", src: "https://img.littlefox.co.kr/static/contents/series/FS0102/featured.jpg" },
            { title: "배트와 친구들", src: "https://img.littlefox.co.kr/static/contents/series/FS0056/featured.jpg" },
            { title: "버드와 킵의 하루", src: "https://img.littlefox.co.kr/static/contents/series/FS0064/featured.jpg" },
            { title: "말하는 강아지 네로", src: "https://img.littlefox.co.kr/static/contents/series/FS0183/featured.jpg" },
            { title: "사우스 스트릿 스쿨", src: "https://img.littlefox.co.kr/static/contents/series/FS0054/featured.jpg" },
            { title: "버드나무에 부는 바람", src: "https://img.littlefox.co.kr/static/contents/series/FS0046/featured.jpg" },
            { title: "에버그린 캠프", src: "https://img.littlefox.co.kr/static/contents/series/FS0178/featured.jpg" },
            { title: "하이디", src: "https://img.littlefox.co.kr/static/contents/series/FS0035/featured.jpg" },
            { title: "지구에 온 앨리", src: "https://img.littlefox.co.kr/static/contents/series/FS0117/featured.jpg" },
            { title: "빨간 머리 앤", src: "https://img.littlefox.co.kr/static/contents/series/FS0033/featured.jpg" },
            { title: "우정", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00027/featured.jpg" }
        ] },
        { name: "인물·역사", count: "371", lines: ["사람의 삶과 역사 속 이야기를", "영어 동화로 만나보세요."], stories: [
            { title: "역사 속의 슈퍼스타", src: "https://img.littlefox.co.kr/static/contents/series/FS0109/featured.jpg" },
            { title: "뉴스 속의 인물들", src: "https://img.littlefox.co.kr/static/contents/series/FS0075/featured.jpg" },
            { title: "과학자 & 발명가", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00028/featured.jpg" },
            { title: "기업가 & 선구자", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00029/featured.jpg" },
            { title: "예술가 & 작가", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00030/featured.jpg" },
            { title: "환경 & 인권 운동가", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00031/featured.jpg" },
            { title: "지도자", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00032/featured.jpg" },
            { title: "사진 여행: 역사 속으로", src: "https://img.littlefox.co.kr/static/contents/series/FS0042/featured.jpg" },
            { title: "할아버지의 역사 이야기", src: "https://img.littlefox.co.kr/static/contents/series/FS0050/featured.jpg" },
            { title: "나의 삶: 역사 속의 직업들", src: "https://img.littlefox.co.kr/static/contents/series/FS0023/featured.jpg" },
            { title: "세계를 뒤흔든 재난", src: "https://img.littlefox.co.kr/static/contents/series/FS0063/featured.jpg" },
            { title: "세계 역사", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00033/featured.jpg" },
            { title: "문화 역사", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00034/featured.jpg" }
        ] },
        { name: "과학·자연·예술·문화", count: "254", lines: ["과학, 자연, 예술과 문화를", "영어 동화로 만나보세요."], stories: [
            { title: "큐티의 과학 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0047/featured.jpg" },
            { title: "지구 & 우주", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00035/featured.jpg" },
            { title: "기술", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00036/featured.jpg" },
            { title: "인체 & 건강", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00037/featured.jpg" },
            { title: "날씨 & 계절", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00038/featured.jpg" },
            { title: "환경", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00039/featured.jpg" },
            { title: "식물", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00040/featured.jpg" },
            { title: "놀라운 세계 명소", src: "https://img.littlefox.co.kr/static/contents/series/FS0057/featured.jpg" },
            { title: "유럽 & 아프리카", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00050/featured.jpg" },
            { title: "아시아 & 아메리카", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00051/featured.jpg" },
            { title: "스포트라이트", src: "https://img.littlefox.co.kr/static/contents/series/FS0098/featured.jpg" },
            { title: "예술", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00047/featured.jpg" },
            { title: "문화", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00048/featured.jpg" },
            { title: "명절 & 기념일", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00049/featured.jpg" }
        ] },
        { name: "파닉스·읽기 학습", count: "471", lines: ["소리와 글자를 익히는 이야기를", "영어 동화로 만나보세요."], stories: [
            { title: "ABC 북", src: "https://img.littlefox.co.kr/static/contents/series/FS0070/featured.jpg" },
            { title: "워드 패밀리", src: "https://img.littlefox.co.kr/static/contents/series/FS0071/featured.jpg" },
            { title: "제인과 핍의 달콤한 모험", src: "https://img.littlefox.co.kr/static/contents/series/FS0179/featured.jpg" },
            { title: "레터팀", src: "https://img.littlefox.co.kr/static/contents/series/FS0118/featured.jpg" },
            { title: "파닉스 스토리 1", src: "https://img.littlefox.co.kr/static/contents/series/FS0111/featured.jpg" },
            { title: "파닉스 스토리 2", src: "https://img.littlefox.co.kr/static/contents/series/FS0112/featured.jpg" },
            { title: "블롭들", src: "https://img.littlefox.co.kr/static/contents/series/FS0127/featured.jpg" },
            { title: "나는 어디에 있을까요?", src: "https://img.littlefox.co.kr/static/contents/series/FS0080/featured.jpg" },
            { title: "나는 누구일까요?", src: "https://img.littlefox.co.kr/static/contents/series/FS0081/featured.jpg" },
            { title: "초록 숲 친구들", src: "https://img.littlefox.co.kr/static/contents/series/FS0073/featured.jpg" },
            { title: "나의 첫 영어책 1", src: "https://img.littlefox.co.kr/static/contents/series/FS0128/featured.jpg" },
            { title: "나의 첫 영어책 2", src: "https://img.littlefox.co.kr/static/contents/series/FS0129/featured.jpg" },
            { title: "나의 첫 영어책 3", src: "https://img.littlefox.co.kr/static/contents/series/FS0130/featured.jpg" }
        ] },
        { name: "생활영어", count: "353", lines: ["일상에서 쓰는 표현을", "영어 동화로 만나보세요."], stories: [
            { title: "켈리 선생님반 아이들", src: "https://img.littlefox.co.kr/static/contents/series/FS0011/featured.jpg" },
            { title: "옛날이야기 마법 헛간", src: "https://img.littlefox.co.kr/static/contents/series/FS0123/featured.jpg" },
            { title: "개구쟁이 리키", src: "https://img.littlefox.co.kr/static/contents/series/FS0036/featured.jpg" },
            { title: "매직 마커", src: "https://img.littlefox.co.kr/static/contents/series/FS0012/featured.jpg" },
            { title: "하나의 앨범", src: "https://img.littlefox.co.kr/static/contents/series/FS0027/featured.jpg" }
        ] },
        { name: "기초 학습", count: "141", lines: ["처음 영어를 만나는 이야기를", "영어 동화로 만나보세요."], stories: [
            { title: "숫자 & 시간", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00052/featured.jpg" },
            { title: "모양 & 색깔", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00053/featured.jpg" },
            { title: "동물", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00054/featured.jpg" },
            { title: "음식 & 물건", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00055/featured.jpg" },
            { title: "직업 & 장소", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00056/featured.jpg" },
            { title: "신체 & 안전", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00057/featured.jpg" },
            { title: "날씨 & 계절", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00058/featured.jpg" },
            { title: "놀이 & 활동", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00059/featured.jpg" },
            { title: "반대 & 비교", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00060/featured.jpg" },
            { title: "가족 & 기타", src: "https://img.littlefox.co.kr/static/contents/topic/SRV00061/featured.jpg" }
        ] }
    ];

    // 주제 버튼·편수·작품 제목은 storiesTopicData만 쓴다
    storiesTopics.querySelector(".stories-topics-chips").replaceChildren(...storiesTopicData.map((topic, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = topic.name;
        if (!index) button.classList.add("is-active");
        button.setAttribute("aria-pressed", index ? "false" : "true");
        return button;
    }));
    storiesTopicButtons = [...storiesTopics.querySelectorAll(".stories-topics-chips button")];
    setStoriesTopic(0);

    function storiesVisibleStories() {
        const stories = storiesTopicData[storiesTopicIndex].stories;
        return storiesTopicLabels.map((_, labelIndex) => stories[(storiesTopicOffset + labelIndex) % stories.length]);
    }

    function applyStoriesTopicSlides(animate) {
        const visible = storiesVisibleStories();
        storiesTopicLabels.forEach((label, labelIndex) => {
            label.textContent = visible[labelIndex].title;
        });
        storiesTopicCovers.forEach((cover, coverIndex) => {
            cover.src = visible[coverIndex].src;
        });
        if (!storiesCast.length) return;
        storiesCast.forEach((thumb, thumbIndex) => {
            thumb.src = visible[thumbIndex].src;
        });
        if (animate && !compactTopics) gsap.fromTo(storiesCast, { opacity: .2 }, { opacity: 1, duration: .35, overwrite: "auto" });
    }

    function setStoriesTopic(index) {
        const topic = storiesTopicData[index];
        if (!topic) return;
        storiesTopicIndex = index;
        storiesTopicOffset = 0;
        storiesTopicButtons.forEach((button, buttonIndex) => {
            const active = buttonIndex === index;
            button.classList.toggle("is-active", active);
            button.setAttribute("aria-pressed", active ? "true" : "false");
        });
        storiesTopicName.textContent = topic.name;
        storiesTopicCount.textContent = topic.count;
        storiesTopicDesc.replaceChildren();
        topic.lines.forEach((line, lineIndex) => {
            if (lineIndex) storiesTopicDesc.append(document.createElement("br"));
            storiesTopicDesc.append(line);
        });
        applyStoriesTopicSlides(storiesCast.length > 0);
    }

    function moveStoriesTopic(dir) {
        const total = storiesTopicData[storiesTopicIndex].stories.length;
        storiesTopicOffset = (storiesTopicOffset + dir + total) % total;
        applyStoriesTopicSlides(true);
    }

    storiesTopics.querySelector(".stories-topics-chips").addEventListener("click", event => {
        const button = event.target.closest("button");
        if (!button || !storiesTopics.classList.contains("is-ready") || button.classList.contains("is-active")) return;
        const index = storiesTopicButtons.indexOf(button);
        if (index < 0) return;
        setStoriesTopic(index);
    });

    storiesTopics.querySelector(".stories-topics-nav").addEventListener("click", event => {
        const button = event.target.closest("button");
        if (!button || !storiesTopics.classList.contains("is-ready")) return;
        moveStoriesTopic(Number(button.dataset.dir));
    });

    function storiesSlotPoints() {
        const root = stories.getBoundingClientRect();
        const originX = root.left + root.width / 2;
        const originY = root.top + root.height / 2;
        return [...storiesTopics.querySelectorAll(".stories-slot-frame")].map(frame => {
            const rect = frame.getBoundingClientRect();
            return {
                x: rect.left + rect.width / 2 - originX,
                y: rect.top + rect.height / 2 - originY,
                w: rect.width,
                h: rect.height
            };
        });
    }

    let storiesSlotCache = null;

    // 이동 전에 슬롯 위치를 저장한다. 전환 중 다시 측정하면 카드가 튄다.
    function storiesSettledSlots() {
        if (storiesSlotCache && storiesSlotCache.length && storiesSlotCache[0].w > 2) return storiesSlotCache;
        const y = gsap.getProperty(storiesTopics, "y");
        gsap.set(storiesTopics, { visibility: "visible", y: 0 });
        const points = storiesSlotPoints();
        gsap.set(storiesTopics, { y: y || 0 });
        if (!points.length || points[0].w < 2) return points;
        storiesSlotCache = points;
        return points;
    }

    // 주제 슬롯은 갤러리의 썸네일을 재사용한다.
    function storiesEnsureCast() {
        if (storiesCast.length) return storiesSettledSlots();
        const points = storiesSettledSlots();
        if (!points.length) return [];
        const away = new Set(storiesSideFlyThumbs(new Set(storiesChartCoverThumbs()), new Set(storiesLevelsCoverThumbs())));
        const targetY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
        storiesCast = storiesPickCast(points.length, targetY, storiesThumbs.filter(thumb => !away.has(thumb)));
        applyStoriesTopicSlides(false);
        return points;
    }

    function storiesReleaseCast() {
        if (!storiesCast.length) return;
        storiesCast.forEach(thumb => {
            gsap.set(thumb, {
                clearProps: "zIndex",
                width: Number(thumb.dataset.w),
                height: Number(thumb.dataset.h),
                borderRadius: 8
            });
            if (thumb.dataset.src) thumb.src = thumb.dataset.src;
        });
        storiesCast = [];
    }
    function storiesPickCast(count, targetY, source) {
        const visible = (source || storiesThumbs).filter(thumb => thumb.dataset.inner !== "1" && thumb.dataset.wide !== "1");
        const pool = visible.length >= count ? visible : storiesThumbs;
        const nearest = [...pool].sort((a, b) => {
            const delta = Math.abs(Number(a.dataset.y) - targetY) - Math.abs(Number(b.dataset.y) - targetY);
            return delta || Number(a.dataset.x) - Number(b.dataset.x);
        }).slice(0, Math.max(count * 4, count));
        nearest.sort((a, b) => Number(a.dataset.x) - Number(b.dataset.x));
        if (nearest.length <= count) return nearest;
        const picked = [];
        const used = new Set();
        for (let index = 0; index < count; index++) {
            let at = Math.round((index * (nearest.length - 1)) / Math.max(count - 1, 1));
            for (let guard = 0; used.has(at) && guard < nearest.length; guard++) at = (at + 1) % nearest.length;
            if (used.has(at)) break;
            used.add(at);
            picked.push(nearest[at]);
        }
        return picked;
    }

    resetStories();

    if (compactTopics && !reduceMotion) {
        let readableHeight = Math.min(stories.clientHeight, sceneViewportHeight());
        let measuredStageHeight = stories.clientHeight;
        let refreshFrame = 0;
        const measurePanels = (refresh = true) => {
            // 주소창이 다시 펼쳐져도 아래 버튼이 가려지지 않도록 작은 화면 높이를 유지한다.
            readableHeight = Math.min(readableHeight, stories.clientHeight, sceneViewportHeight());
            const overflow = Math.max(0, Math.ceil(storiesTopics.scrollHeight - readableHeight));
            storiesLevelsHeight = storiesLevels.offsetHeight;
            const levelsOverflow = Math.max(0, Math.ceil(storiesLevelsHeight + 32 - readableHeight));
            const resized = measuredStageHeight !== stories.clientHeight;
            measuredStageHeight = stories.clientHeight;
            if (overflow === storiesTopicsOverflow && levelsOverflow === storiesLevelsOverflow && !resized) return;
            storiesTopicsOverflow = overflow;
            storiesLevelsOverflow = levelsOverflow;
            storiesScroll.style.setProperty("--stories-topics-overflow", `${overflow}px`);
            storiesScroll.style.setProperty("--stories-levels-overflow", `${levelsOverflow}px`);
            if (refresh && !refreshFrame) {
                refreshFrame = requestAnimationFrame(() => {
                    refreshFrame = 0;
                    ScrollTrigger.refresh();
                });
            }
        };
        measurePanels(false);
        ScrollTrigger.addEventListener("refreshInit", () => measurePanels(false));
        const topicsResize = new ResizeObserver(() => measurePanels());
        topicsResize.observe(storiesTopics);
        topicsResize.observe(storiesLevels);
        topicsResize.observe(stories);
        document.fonts?.ready.then(() => measurePanels());
    }

    function storiesSplit(self) {
        const total = self.end - self.start;
        const height = compactTopics ? stories.clientHeight : sceneViewportHeight();
        const extra = height * 1.2;
        const reading = storiesTopicsOverflow + storiesLevelsOverflow;
        const main = Math.max(height, total - extra - reading);
        const y = self.progress * total;
        // 긴 단계표와 주제 내용을 각각 끝까지 읽은 뒤 다음 장면으로 이동한다.
        const levelsRead = clamp(y - main * STORIES_LEVELS_END, 0, storiesLevelsOverflow);
        const topicsRead = clamp(y - levelsRead - main * STORIES_TOPICS_END, 0, storiesTopicsOverflow);
        return {
            main: clamp((y - levelsRead - topicsRead) / main, 0, 1),
            levelsRead,
            topicsRead,
            exit: clamp((y - main - reading) / extra, 0, 1)
        };
    }

    function paintStoriesExit(exit) {
        if (!storiesStage) return;
        const iris = clamp(exit / STORIES_IRIS_END, 0, 1);
        if (exit <= 0) {
            gsap.set(storiesStage, { clearProps: "clipPath,opacity" });
            gsap.set(stories, { backgroundColor: "#fff" });
            if (isInAppBrowser) storiesScroll.style.backgroundColor = "#fff";
            storiesStage.style.pointerEvents = "";
            return;
        }
        const radius = lerp(Math.hypot(window.innerWidth, window.innerHeight) * 0.5, 5, iris);
        const ink = clamp(iris / 0.18, 0, 1);
        gsap.set(storiesStage, {
            clipPath: `circle(${radius}px at 50% 50%)`,
            opacity: iris >= 0.98 ? 0 : 1
        });
        const backgroundColor = gsap.utils.interpolate("#ffffff", "#111111", ink);
        gsap.set(stories, { backgroundColor });
        if (isInAppBrowser) storiesScroll.style.backgroundColor = backgroundColor;
        storiesStage.style.pointerEvents = "none";
    }

    function syncStoriesScroll(self) {
        const split = storiesSplit(self);
        storiesProgress = split.main;
        storiesTopicsRead = split.topicsRead;
        storiesLevelsRead = split.levelsRead;
        if (!storiesGalleryArmed && storiesScrolledIn(self) >= STORIES_GALLERY_SCROLL) {
            storiesGalleryArmed = true;
        }
        const galleryIntro = !storiesGalleryVisible || switching;
        if (storiesGalleryArmed && storiesChartT(storiesProgress) > 0 && galleryIntro) {
            settleStoriesGallery();
        }
        storiesFollow();
        if (storiesGalleryArmed && (storiesGalleryVisible || switching)) {
            paintStoriesPanels(storiesChartT(storiesProgress), storiesLevelsT(storiesProgress), storiesTopicsT(storiesProgress), !switching, split.exit > 0);
        }
        paintStoriesExit(split.exit);
        placeScrollDotFromExit(split.exit);
        paintScrollConnector();
    }

    if (!reduceMotion) {
        const storiesTrigger = ScrollTrigger.create({
            trigger: storiesScroll,
            start: "top top",
            end: "bottom bottom",
            onLeaveBack: disarmStoriesGallery,
            onRefresh: syncStoriesScroll,
            onUpdate: syncStoriesScroll
        });
        if (storiesTrigger.isActive) syncStoriesScroll(storiesTrigger);
    }
}

// 06. 동화에서 동요로: 선 그리기, LP, 흰 원 전환
// ---------------------------------------------------------------------------
// 동화와 동요가 공유하는 점. SVG 좌표를 화면 좌표로 변환해 배치한다.
let scrollDrawActive = false;
let scrollDrawProgress = 0;
let scrollDrawHold = 0;
let scrollDrawMeasuring = false;
const compactScrollDraw = window.matchMedia("(max-width: 1199px), (hover: none) and (pointer: coarse)").matches;
let mobileScrollDraw = null;
let scrollDrawLengthCache = null;
let scrollNoteGeometryCache = null;
const scrollDot = document.querySelector(".scroll-draw__dot");
let scrollDotRadius = 6;

function setScrollDotRadius(radius = 6) {
    if (scrollDotRadius === radius) return;
    scrollDotRadius = radius;
    // Draw at the final size instead of magnifying a tiny composited bitmap.
    if (scrollDot) scrollDot.style.setProperty("--scroll-dot-radius", `${radius}px`);
}
const scrollDrawPath = document.querySelector("#draw-path");
const scrollNoteReveal = document.querySelector("#draw-reveal-path");
const scrollLpPath = document.querySelector("#lp-player-path");
const scrollStem = document.querySelector(".scroll-draw__stem");
const scrollDrawSvg = document.querySelector(".scroll-draw");
const scrollExitPath = document.querySelector(".scroll-exit__path");
const scrollOpen = document.querySelector(".scroll-open");

// 음표의 원본은 M/L로 이어진 폴리라인이다. 길이와 지난 구간을 한 번만 준비한다.
function scrollNoteGeometry() {
    if (scrollNoteGeometryCache) return scrollNoteGeometryCache;
    const values = scrollDrawPath.getAttribute("d").match(/[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi).map(Number);
    const points = [];
    let distance = 0;
    let prefix = "";
    for (let index = 0; index < values.length; index += 2) {
        const x = values[index];
        const y = values[index + 1];
        if (points.length) {
            const previous = points[points.length - 1];
            distance += Math.hypot(x - previous.x, y - previous.y);
        }
        prefix += `${points.length ? " L" : "M"}${x} ${y}`;
        points.push({ x, y, distance, prefix });
    }
    scrollNoteGeometryCache = { points, length: distance };
    return scrollNoteGeometryCache;
}

function scrollNotePointAt(distance) {
    const { points, length } = scrollNoteGeometry();
    const position = clamp(distance, 0, length);
    let low = 0;
    let high = points.length - 1;
    while (low + 1 < high) {
        const middle = (low + high) >> 1;
        if (points[middle].distance <= position) low = middle;
        else high = middle;
    }
    const from = points[low];
    const to = points[high];
    const t = (position - from.distance) / (to.distance - from.distance || 1);
    return { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t), prefix: from.prefix };
}

function paintScrollNote(progress) {
    if (!scrollNoteReveal) return;
    const { length } = scrollNoteGeometry();
    const t = clamp(progress, 0, 1);
    const point = scrollNotePointAt(length * t);
    // 아직 그리지 않은 구간은 점선으로 가리지 않고 경로 데이터에서 완전히 제외한다.
    const drawing = t > 0 ? `${point.prefix} L${point.x} ${point.y}` : "";
    if (scrollNoteReveal.getAttribute("d") !== drawing) scrollNoteReveal.setAttribute("d", drawing);
    const visibility = t > 0 ? "visible" : "hidden";
    if (scrollNoteReveal.style.visibility !== visibility) scrollNoteReveal.style.visibility = visibility;
}

function scrollDrawLengths() {
    if (scrollDrawLengthCache) return scrollDrawLengthCache;
    const noteLen = scrollDrawPath ? scrollNoteGeometry().length : 0;
    const lpLen = scrollLpPath ? scrollLpPath.getTotalLength() : 0;
    scrollDrawLengthCache = { noteLen, lpLen, total: noteLen + lpLen || 1 };
    return scrollDrawLengthCache;
}

// 마스크와 LP 경로의 길이를 연결한다. getScreenCTM에 LP의 translate가 포함된다.
function scrollDotPoint(progress) {
    if (!scrollDrawPath) return null;
    const { noteLen, lpLen, total } = scrollDrawLengths();
    const dist = total * clamp(progress, 0, 1);
    const path = scrollLpPath && dist > noteLen ? scrollLpPath : scrollDrawPath;
    const localT = path === scrollDrawPath ? (noteLen ? dist / noteLen : 0) : (lpLen ? (dist - noteLen) / lpLen : 1);
    const point = path === scrollDrawPath
        ? scrollNotePointAt(noteLen * clamp(localT, 0, 1))
        : path.getPointAtLength(lpLen * clamp(localT, 0, 1));
    const local = path.ownerSVGElement.createSVGPoint();
    local.x = point.x;
    local.y = point.y;
    const ctm = (path === scrollDrawPath ? scrollDrawSvg : path).getScreenCTM();
    if (!ctm) return null;
    return local.matrixTransform(ctm);
}

function placeScrollDot(progress) {
    const screen = scrollDotPoint(progress);
    if (!screen || !scrollDot) return;
    setScrollDotRadius();
    gsap.set(scrollDot, { x: screen.x, y: screen.y, opacity: 1, scale: 1 });
}

function connectorGrow() {
    if (!storiesScroll || !scrollDrawSvg) return 0;
    const scroll = window.scrollY;
    const sectionTop = storiesScroll.getBoundingClientRect().top + scroll;
    const total = storiesScroll.offsetHeight - window.innerHeight;
    const extra = window.innerHeight * 1.2;
    const main = Math.max(window.innerHeight, total - extra);
    const growStart = sectionTop + main + extra * STORIES_IRIS_END;
    const growEnd = scrollDrawSvg.getBoundingClientRect().top + scroll - window.innerHeight * 0.8;
    if (growEnd <= growStart) return scroll >= growEnd ? 1 : 0;
    return clamp((scroll - growStart) / (growEnd - growStart), 0, 1);
}

function alignScrollDraw() {
    if (!scrollDrawSvg || !scrollDrawPath) return;
    const width = scrollDrawSvg.getBoundingClientRect().width;
    if (!width) return;
    const start = scrollNotePointAt(0);
    const section = scrollDrawSvg.parentElement.getBoundingClientRect();
    const viewportShift = window.innerWidth / 2 - (section.left + section.width / 2);
    const shift = viewportShift + width / 2 - (start.x / scrollDrawSvg.viewBox.baseVal.width) * width;
    scrollDrawSvg.style.transform = `translate(${shift}px, ${scrollDrawHold}px)`;
}

// 2072/2520: SVG의 레코드 중심. 도안을 바꾸면 함께 수정할 것.
function updateRecordHold() {
    if (scrollDrawMeasuring || !scrollDrawSvg || !scrollLpPath) {
        scrollDrawHold = 0;
        return;
    }
    const rect = scrollDrawSvg.getBoundingClientRect();
    const docTop = rect.top + window.scrollY - scrollDrawHold;
    const height = rect.height;
    if (!height) return;
    const { noteLen, total } = scrollDrawLengths();
    const noteShare = noteLen / total;
    const holdStart = noteShare + (1 - noteShare) * 0.56;
    const holdEnd = noteShare + (1 - noteShare) * 0.95;
    const start = docTop - window.innerHeight * 0.8;
    const end = docTop + height - window.innerHeight * 0.3;
    const recordOffset = (2072 / 2520) * height;
    const holdAt = progress => {
        const scroll = start + clamp(progress, 0, 1) * (end - start);
        const naturalCenter = docTop - scroll + recordOffset;
        return Math.max(0, window.innerHeight * 0.5 - naturalCenter);
    };
    if (scrollDrawProgress < holdStart) scrollDrawHold = 0;
    else if (scrollDrawProgress < holdEnd) scrollDrawHold = holdAt(scrollDrawProgress);
    else scrollDrawHold = holdAt(holdEnd);
}

function paintScrollConnector() {
    if (compactScrollDraw) {
        mobileScrollDraw?.schedule();
        return;
    }
    if (!scrollStem || !scrollDrawPath || !stories || reduceMotion) return;
    updateRecordHold();
    alignScrollDraw();
    const pathStart = scrollDotPoint(0);
    if (!pathStart) return;
    const grow = connectorGrow();
    const originY = stories.getBoundingClientRect().top + stories.clientHeight / 2;
    const tipY = lerp(originY, pathStart.y, grow);
    const top = Math.min(originY, tipY);
    const height = Math.abs(tipY - originY);
    const width = scrollDrawSvg.getBoundingClientRect().width;
    gsap.set(scrollStem, {
        x: pathStart.x,
        y: top,
        xPercent: -50,
        height: Math.max(0, height),
        width: width ? 2.4 * width / 1180 : 2,
        opacity: grow > 0.001 && height > 1 ? 1 : 0
    });
    if (!scrollDot || scrollDrawActive || grow <= 0 || scrollDrawProgress >= 1) return;
    setScrollDotRadius();
    gsap.set(scrollDot, { x: pathStart.x, y: tipY, opacity: 1, scale: 1 });
}

function placeScrollDotFromExit(exit) {
    if (compactScrollDraw) {
        mobileScrollDraw?.schedule();
        return;
    }
    if (!scrollDot || scrollDrawActive || connectorGrow() > 0) return;
    setScrollDotRadius();
    const iris = clamp(exit / STORIES_IRIS_END, 0, 1);
    if (iris < 0.92) {
        gsap.set(scrollDot, { opacity: 0 });
        return;
    }
    const pathStart = scrollDotPoint(0);
    gsap.set(scrollDot, {
        x: pathStart ? pathStart.x : window.innerWidth / 2,
        y: window.innerHeight / 2,
        opacity: 1,
        scale: 1
    });
}

function exitStrokeWidth() {
    const matrix = scrollLpPath?.getScreenCTM();
    const width = Number(scrollLpPath?.getAttribute("stroke-width")) || 2.5;
    return matrix ? width * Math.hypot(matrix.a, matrix.b) : 2;
}

function drawEndScroll() {
    const rect = scrollDrawSvg.getBoundingClientRect();
    const top = rect.top + window.scrollY - scrollDrawHold;
    return top + rect.height - window.innerHeight * 0.3;
}

function hideScrollExit() {
    if (scrollExitPath) scrollExitPath.style.opacity = "0";
    if (scrollDot && scrollDrawProgress >= 1) {
        gsap.set(scrollDot, { opacity: 0, scale: 1 });
        setScrollDotRadius();
    }
}

// 연결선·점·확대 원의 X좌표를 맞춰 레코드 아래의 선을 곧게 유지한다.
function paintScrollExit() {
    if (!scrollExitPath || !scrollDrawPath || !scrollOpen || reduceMotion) return;
    const openRect = scrollOpen.getBoundingClientRect();
    if (scrollDrawProgress < 1 || openRect.bottom < 0) {
        hideScrollExit();
        return;
    }

    const end = scrollDotPoint(1);
    if (!end) return;

    const scroll = window.scrollY;
    const pageEndY = end.y + scroll;
    const centerX = end.x;
    const start = drawEndScroll();
    const openTop = openRect.top + scroll;
    const available = Math.max(window.innerHeight * 0.34, openTop - start);
    const drawScroll = Math.min(window.innerHeight * 0.16, available * 0.42);
    const endY0 = pageEndY - start;
    const drop = Math.max(window.innerHeight * 0.28, window.innerHeight * 0.36 - endY0 + drawScroll);
    const pageArriveY = pageEndY + drop;

    const yOf = pageY => pageY - scroll;
    const endScreenY = yOf(pageEndY);
    const stroke = exitStrokeWidth();
    const bridgeStart = Math.min(endScreenY, openRect.top);
    const drawT = clamp((scroll - start) / drawScroll, 0, 1);

    const straightT = clamp((scroll - (start + drawScroll)) / Math.max(1, available - drawScroll), 0, 1);
    const travel = Math.max(1, scrollOpen.offsetHeight - window.innerHeight);
    const bloomT = clamp((scroll - openTop) / travel, 0, 1);
    const showBloom = scroll >= openTop && openRect.bottom > 0 && straightT >= 1;
    const arriveY = yOf(pageArriveY);
    // 원이 화면 중앙에서 커지는 동안 선 끝도 같은 지점에 고정한다.
    const tipY = showBloom
        ? window.innerHeight / 2
        : lerp(pageArriveY, openTop + window.innerHeight / 2, straightT) - scroll;
    // 이어지는 선 전체를 같은 SVG 경로로 그려 CSS 막대와의 픽셀 경계를 없앤다.
    const drawnTipY = drawT < 1 ? lerp(endScreenY, arriveY, drawT) : tipY;
    scrollExitPath.setAttribute("d", `M ${centerX} ${bridgeStart} V ${drawnTipY}`);
    scrollExitPath.style.strokeWidth = stroke + "px";
    scrollExitPath.style.strokeDasharray = "none";
    scrollExitPath.style.strokeDashoffset = "0";
    scrollExitPath.style.opacity = drawnTipY - bridgeStart > 1 ? "1" : "0";

    const coverRadius = Math.hypot(window.innerWidth, window.innerHeight) * 0.54;

    if (scrollDot && (!scrollDrawActive || scrollDrawProgress >= 1)) {
        setScrollDotRadius(showBloom ? lerp(6, coverRadius, bloomT) : 6);
        if (showBloom) {
            gsap.set(scrollDot, {
                x: centerX,
                y: window.innerHeight / 2,
                scale: 1,
                opacity: 1,
                transformOrigin: "50% 50%"
            });
        } else if (drawT < 1) {
            gsap.set(scrollDot, { x: centerX, y: drawnTipY, scale: 1, opacity: 1 });
        } else {
            gsap.set(scrollDot, { x: centerX, y: tipY, scale: 1, opacity: 1 });
        }
    }

    if (bloomT > 0.96) {
        scrollExitPath.style.opacity = "0";
    }
    paintSong();
}

function setDrawOffset(path, offset) {
    if (!path) return;
    const remaining = clamp(Number(offset), 0, 1);
    if (path === scrollDrawPath) {
        paintScrollNote(1 - remaining);
        return;
    }
    const visibility = remaining >= 1 ? "hidden" : "visible";
    if (path.style.visibility !== visibility) path.style.visibility = visibility;
    const { noteLen, lpLen } = scrollDrawLengths();
    const distance = String(remaining * (path === scrollDrawPath ? noteLen : lpLen));
    if (path.getAttribute("stroke-dashoffset") === distance) return;
    path.style.strokeDashoffset = distance;
    path.setAttribute("stroke-dashoffset", distance);
}

// 모바일 관성 스크롤에서도 선과 점은 같은 SVG 좌표와 변환을 공유한다.
// 화면 고정 점은 마지막 흰 원 전환에만 사용한다.
function initMobileScrollDraw() {
    const ns = "http://www.w3.org/2000/svg";
    const make = (tag, attributes) => {
        const element = document.createElementNS(ns, tag);
        element.setAttribute("opacity", "0");
        Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
        scrollDrawSvg.appendChild(element);
        return element;
    };
    const startPoint = scrollNotePointAt(0);
    const { noteLen, lpLen, total } = scrollDrawLengths();
    const noteShare = noteLen / total;
    const lpOffset = scrollLpPath?.transform.baseVal.consolidate()?.matrix;
    const pointAt = progress => {
        const distance = total * clamp(progress, 0, 1);
        if (!scrollLpPath || distance <= noteLen) {
            return scrollNotePointAt(Math.min(noteLen, distance));
        }
        const point = scrollLpPath.getPointAtLength(Math.min(lpLen, distance - noteLen));
        return lpOffset ? point.matrixTransform(lpOffset) : point;
    };
    const endPoint = pointAt(1);
    const strokeWidth = scrollLpPath?.getAttribute("stroke-width") || "2.5";
    const connector = make("line", { class: "scroll-draw__mobile-line", x1: startPoint.x, x2: startPoint.x, stroke: "#fff", "stroke-width": strokeWidth });
    const lpDrawing = scrollLpPath?.getAttribute("d") || `M ${endPoint.x} ${endPoint.y}`;
    const lpInverse = lpOffset?.inverse();
    const exit = make("path", {
        class: "scroll-draw__mobile-line",
        d: lpDrawing,
        transform: scrollLpPath?.getAttribute("transform") || "",
        fill: "none", stroke: "#fff", "stroke-width": strokeWidth,
        "stroke-linecap": "round", "stroke-linejoin": "round"
    });
    const dot = make("circle", { class: "scroll-draw__mobile-dot", r: 6, fill: "#fff" });
    document.documentElement.classList.add("has-mobile-scroll-draw");
    let geometry;
    let frame = 0;
    let shift = 0;
    let appliedShift = 0;
    let hold = 0;
    let wasVisible = false;

    const set = (element, name, value) => {
        const next = String(value);
        if (element.getAttribute(name) !== next) element.setAttribute(name, next);
    };
    const paint = () => {
        frame = 0;
        if (!geometry) return;
        const g = geometry;
        const scroll = window.scrollY;
        const visibleHeight = window.innerHeight;
        if (scroll < g.exitStart - g.height || scroll > g.openTop + g.openHeight + g.height) {
            if (wasVisible) {
                set(connector, "opacity", 0);
                set(exit, "opacity", 0);
                set(dot, "opacity", 0);
                gsap.set(scrollDot, { opacity: 0 });
                setScrollDotRadius();
                paintSong();
                wasVisible = false;
            }
            return;
        }
        wasVisible = true;
        const progress = clamp((scroll - g.drawStart) / (g.drawEnd - g.drawStart), 0, 1);
        scrollDrawProgress = progress;
        scrollDrawActive = progress > 0 && progress < 1;

        // 저장한 문서 좌표로 계산해 스타일 변경 직후 레이아웃을 다시 읽지 않는다.
        const holdStart = noteShare + (1 - noteShare) * 0.56;
        const holdEnd = noteShare + (1 - noteShare) * 0.95;
        const holdProgress = clamp(progress, holdStart, holdEnd);
        const holdScroll = lerp(g.drawStart, g.drawEnd, holdProgress);
        hold = progress < holdStart ? 0 : Math.max(0, g.height * 0.5 - (g.top - holdScroll + 2072 * g.scale));
        scrollDrawHold = hold;
        const transform = `translate(${shift}px, ${hold}px)`;
        if (scrollDrawSvg.style.transform !== transform) scrollDrawSvg.style.transform = transform;
        appliedShift = shift;

        setDrawOffset(scrollDrawPath, String(1 - clamp(progress / noteShare, 0, 1)));
        setDrawOffset(scrollLpPath, String(1 - clamp((progress - noteShare) / (1 - noteShare), 0, 1)));

        const origin = g.storyTop + clamp(scroll - g.storyTop, 0, g.storyTravel) + g.height / 2;
        const grow = clamp((scroll - g.growStart) / Math.max(1, g.drawStart - g.growStart), 0, 1);
        const localY = pageY => (pageY - g.top - hold) / g.scale;
        const connectorTip = lerp(origin, g.top + hold + startPoint.y * g.scale, grow);
        set(connector, "y1", localY(origin));
        set(connector, "y2", localY(connectorTip));
        set(connector, "opacity", grow > 0 ? 1 : 0);

        const pageEnd = g.top + hold + endPoint.y * g.scale;
        const available = Math.max(g.height * 0.34, g.openTop - g.drawEnd);
        const drawScroll = Math.min(g.height * 0.16, available * 0.42);
        const drop = Math.max(g.height * 0.28, g.height * 0.36 - (pageEnd - g.drawEnd) + drawScroll);
        const arrive = pageEnd + drop;
        const drawT = clamp((scroll - g.drawEnd) / drawScroll, 0, 1);
        const straightT = clamp((scroll - g.drawEnd - drawScroll) / Math.max(1, available - drawScroll), 0, 1);
        const bloom = progress === 1 && scroll >= g.openTop && scroll < g.openTop + g.openHeight && straightT === 1;
        // 확대 원은 화면에 고정되므로 선 끝도 매 프레임 같은 화면 좌표까지 이어 준다.
        const exitTip = bloom
            ? scroll + visibleHeight / 2
            : drawT < 1 ? lerp(pageEnd, arrive, drawT) : lerp(arrive, g.openTop + visibleHeight / 2, straightT);
        const bloomT = clamp((scroll - g.openTop) / Math.max(1, g.openHeight - visibleHeight), 0, 1);
        // LP의 마지막 세로선부터 점까지 한 경로로 이어 같은 방식으로 렌더링한다.
        if (progress === 1) {
            const tail = scrollDrawSvg.createSVGPoint();
            tail.x = endPoint.x;
            tail.y = localY(exitTip);
            const localTail = lpInverse ? tail.matrixTransform(lpInverse) : tail;
            set(exit, "d", `${lpDrawing} L ${localTail.x} ${localTail.y}`);
        }
        set(exit, "opacity", progress === 1 && bloomT <= 0.96 ? 1 : 0);
        set(scrollLpPath, "opacity", progress === 1 ? 0 : 1);

        let point;
        if (progress > 0 && progress < 1) point = pointAt(progress);
        else if (progress === 1) point = { x: endPoint.x, y: localY(exitTip) };
        else point = { x: startPoint.x, y: localY(connectorTip) };
        const iris = clamp((scroll - g.exitStart) / (g.height * 1.2 * STORIES_IRIS_END), 0, 1);
        set(dot, "cx", point.x);
        set(dot, "cy", point.y);
        set(dot, "r", 6 / g.scale);
        set(dot, "opacity", !bloom && iris >= 0.92 && scroll < g.openTop ? 1 : 0);

        setScrollDotRadius(bloom ? lerp(6, Math.hypot(window.innerWidth, visibleHeight) * 0.54, bloomT) : 6);
        gsap.set(scrollDot, { x: g.width / 2, y: visibleHeight / 2, opacity: bloom ? 1 : 0, scale: 1 });
        // 배경과 제목도 흰 원을 배치한 같은 프레임에 갱신한다.
        if (progress === 1 || songIntroHold) paintSong();
    };
    const schedule = () => {
        if (!frame) frame = requestAnimationFrame(paint);
    };
    const measure = () => {
        const rect = scrollDrawSvg.getBoundingClientRect();
        const storyRect = storiesScroll.getBoundingClientRect();
        const openRect = scrollOpen.getBoundingClientRect();
        const width = document.documentElement.clientWidth;
        const height = stories.clientHeight;
        const scale = rect.width / scrollDrawSvg.viewBox.baseVal.width;
        const top = rect.top + window.scrollY - hold;
        // 다음 프레임의 예정 이동량이 아니라 실제 반영된 이동량만 측정값에서 뺀다.
        const left = rect.left - appliedShift;
        const storyTop = storyRect.top + window.scrollY;
        const trigger = ScrollTrigger.getAll().find(item => item.trigger === storiesScroll && !item.vars.endTrigger);
        const storyTravel = Math.max(0, storyRect.height - height);
        const totalTravel = trigger ? trigger.end - trigger.start : storyTravel;
        const reading = storiesTopicsOverflow + storiesLevelsOverflow;
        const main = Math.max(height, totalTravel - height * 1.2 - reading);
        const exitStart = storyTop + main + reading;
        shift = width / 2 - left - startPoint.x * scale;
        geometry = {
            top, scale, width, height, storyTop, storyTravel,
            drawStart: top - height * 0.8,
            drawEnd: top + rect.height - height * 0.3,
            exitStart,
            growStart: exitStart + height * 1.2 * STORIES_IRIS_END,
            openTop: openRect.top + window.scrollY,
            openHeight: openRect.height
        };
        schedule();
    };
    mobileScrollDraw = { schedule };
    // 주소창이 접히는 높이 변화는 진행률의 시작·끝을 바꾸지 않는다.
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    window.visualViewport?.addEventListener("resize", schedule, { passive: true });
    ScrollTrigger.addEventListener("refresh", measure);
    measure();
}

// 마스크와 점은 같은 진행률을 사용한다. 경로를 측정하면 점도 다시 배치한다.
function initScrollDraw() {
    if (!scrollDrawSvg || !scrollDrawPath) return;
    if (scrollDot) document.body.appendChild(scrollDot);
    const lengths = scrollDrawLengths();
    if (scrollLpPath) scrollLpPath.setAttribute("stroke-dasharray", `${lengths.lpLen} ${lengths.lpLen}`);
    const paintDraw = (progress) => {
        scrollDrawProgress = progress;
        const { noteLen, total } = scrollDrawLengths();
        const noteShare = noteLen / total;
        if (!scrollLpPath || progress <= noteShare) {
            setDrawOffset(scrollDrawPath, String(1 - (noteShare ? progress / noteShare : 1)));
            setDrawOffset(scrollLpPath, "1");
            return;
        }
        setDrawOffset(scrollDrawPath, "0");
        setDrawOffset(scrollLpPath, String(1 - (progress - noteShare) / (1 - noteShare)));
    };

    if (reduceMotion) {
        paintDraw(1);
        return;
    }

    if (compactScrollDraw && storiesScroll && stories && scrollOpen) {
        initMobileScrollDraw();
        return;
    }

    alignScrollDraw();
    ScrollTrigger.addEventListener("refreshInit", () => {
        scrollDrawMeasuring = true;
        scrollDrawHold = 0;
        alignScrollDraw();
    });
    const repaintScrollDraw = () => {
        scrollDrawMeasuring = false;
        const draw = ScrollTrigger.getAll().find(trigger => trigger.trigger === scrollDrawSvg && trigger.vars.end === "bottom 30%");
        if (draw) paintDraw(draw.progress);
        updateRecordHold();
        alignScrollDraw();
        paintScrollConnector();
        if (draw && draw.isActive) placeScrollDot(draw.progress);
        paintScrollExit();
    };
    ScrollTrigger.addEventListener("refresh", repaintScrollDraw);

    if (storiesScroll) {
        ScrollTrigger.create({
            trigger: storiesScroll,
            start: "top top",
            endTrigger: ".scroll-draw",
            end: "bottom top",
            onUpdate() {
                paintScrollConnector();
                paintScrollExit();
            }
        });
    }

    ScrollTrigger.create({
        trigger: ".scroll-draw",
        start: "top 80%",
        end: "bottom 30%",
        scrub: 1,
        onToggle(self) {
            scrollDrawActive = self.isActive;
            paintDraw(self.progress);
            updateRecordHold();
            alignScrollDraw();
            if (self.isActive) placeScrollDot(self.progress);
            paintScrollConnector();
            paintScrollExit();
        },
        onUpdate(self) {
            paintDraw(self.progress);
            updateRecordHold();
            alignScrollDraw();
            paintScrollConnector();
            paintScrollExit();
            if (self.progress < 1) placeScrollDot(self.progress);
        }
    });

    if (scrollOpen) {
        ScrollTrigger.create({
            trigger: ".scroll-draw",
            start: "bottom 30%",
            endTrigger: ".scroll-open",
            end: "bottom top",
            onUpdate: paintScrollExit
        });
    }
}

// 07. 동요: 미리 듣기, 제목 교체, 390곡의 두 정지 지점
// ---------------------------------------------------------------------------
const songScroll = document.querySelector(".song-scroll");
const songStage = document.querySelector(".song-stage");
const songIntro = document.querySelector(".song-intro");
const songIntroPin = document.querySelector(".song-intro-pin");
const songIntroCopy = document.querySelector(".song-intro-copy");
const songPlayer = document.querySelector(".song-player");
const songVinyl = document.querySelector(".song-vinyl");
const songVinylLabel = document.querySelector(".song-vinyl-label");
const songSleeve = document.querySelector(".song-sleeve");
const songSleeveName = document.querySelector(".song-sleeve-copy b");
const songSleeveCount = document.querySelector(".song-sleeve-copy span");
const songTopics = document.querySelector(".song-topics");
const songHint = document.querySelector(".song-hint");
const songDefaultHint = songHint ? songHint.textContent : "";
const songAudio = new Audio();
songAudio.preload = "none";
// 동요 주제, 곡 수, 이미지, 음원은 아래 배열에서 관리한다.
const songCatalog = [
    { name: "세계 유명 동요", count: 131, image: "images/song-thumb1.png", audio: "mp3/music_cont01.mp3" },
    { name: "율동 동요", count: 13, image: "images/song-thumb2.png", audio: "mp3/music_cont02.mp3" },
    { name: "리틀팍스 동화 주제가", label: "리틀팍스<br>동화 주제가", count: 16, image: "images/song-thumb3.png", audio: "mp3/music_cont03.mp3" },
    { name: "파닉스 송", count: 53, image: "images/song-thumb4.png", audio: "mp3/music_cont04.mp3" },
    { name: "기초 학습", count: 37, image: "images/song-thumb5.png", audio: "mp3/music_cont05.mp3" },
    { name: "사이트 워드 송", count: 20, image: "images/song-thumb6.png", audio: "mp3/music_cont06.mp3" },
    { name: "생활 영어", count: 72, image: "images/song-thumb7.png", audio: "mp3/music_cont07.mp3" },
    { name: "자장가", count: 16, image: "images/song-thumb8.png", audio: "mp3/music_cont08.mp3" },
    { name: "크리스마스 & 핼러윈", label: "크리스마스<br>& 핼러윈", count: 34, image: "images/song-thumb9.png", audio: "mp3/music_cont09.mp3" }
];
let songIndex = 0;
let songOut = false;
let songTopicButtons = [];
let songIntroHold = null;
let songPlayRequest = 0;

function songAudioFailed() {
    if (!songOut) return;
    tuckSong();
    if (songHint) songHint.textContent = "음악을 재생하지 못했어요. 주제를 다시 눌러주세요.";
}

// 이전 play()의 실패 응답이 새 곡을 중단하지 않도록 요청 번호를 확인한다.
function playSongAudio() {
    const request = ++songPlayRequest;
    const source = songCatalog[songIndex].audio;
    if (songHint) songHint.textContent = songDefaultHint;
    if (songAudio.getAttribute("src") !== source || songAudio.error) {
        songAudio.pause();
        songAudio.src = source;
    }
    songAudio.play().catch(error => {
        // 이전 곡의 재생 요청이 취소된 경우 현재 곡은 계속 재생한다.
        if (request !== songPlayRequest || error.name === "AbortError") return;
        songAudioFailed();
    });
}

songAudio.addEventListener("playing", () => {
    if (songOut && songVinyl) songVinyl.classList.add("is-out");
});
["pause", "waiting"].forEach(event => {
    songAudio.addEventListener(event, () => {
        if (songVinyl) songVinyl.classList.remove("is-out");
    });
});
songAudio.addEventListener("ended", tuckSong);
songAudio.addEventListener("error", songAudioFailed);

function songSlideX() {
    return songVinyl ? songVinyl.offsetWidth * 0.72 : 0;
}

function showSong(index) {
    const song = songCatalog[index];
    if (!song) return;
    songIndex = index;
    if (songVinylLabel) songVinylLabel.src = song.image;
    if (songSleeveName) songSleeveName.textContent = song.name;
    if (songSleeveCount) songSleeveCount.textContent = `${song.count}곡`;
    songTopicButtons.forEach((button, buttonIndex) => {
        const active = buttonIndex === index;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", active ? "true" : "false");
    });
}

function ejectSong() {
    if (!songVinyl) return;
    songOut = true;
    gsap.to(songVinyl, { x: songSlideX(), duration: 0.85, ease: "power3.out", overwrite: "auto" });
    playSongAudio();
}

function tuckSong() {
    if (!songVinyl) return;
    songOut = false;
    songPlayRequest++;
    songAudio.pause();
    songVinyl.classList.remove("is-out");
    gsap.to(songVinyl, { x: 0, duration: 0.7, ease: "power3.inOut", overwrite: "auto" });
}

function chooseSong(index) {
    if (!songCatalog[index]) return;
    const same = index === songIndex;
    showSong(index);
    if (same && songOut) tuckSong();
    else if (songOut) {
        gsap.fromTo(songVinyl, { x: songSlideX() * 0.82 }, { x: songSlideX(), duration: 0.45, ease: "power2.out", overwrite: "auto" });
        playSongAudio();
    }
    else ejectSong();
}

let songIntroMetrics = null;
let songOpenLayout = null;
const invalidateSongLayout = () => { songIntroMetrics = null; songOpenLayout = null; };
ScrollTrigger.addEventListener("refresh", invalidateSongLayout);
document.fonts?.ready.then(invalidateSongLayout);

function songOpenBounds() {
    if (!scrollOpen) return null;
    if (!songOpenLayout) {
        const rect = scrollOpen.getBoundingClientRect();
        songOpenLayout = { top: rect.top + window.scrollY, height: rect.height };
    }
    const top = songOpenLayout.top - window.scrollY;
    return { top, bottom: top + songOpenLayout.height, height: songOpenLayout.height };
}

function songIntroMaxScale(shrinkStart) {
    const heading = songIntroCopy?.querySelector("h2");
    if (!heading) return 1;
    if (!songIntroMetrics) {
        const current = parseFloat(getComputedStyle(songIntroCopy).getPropertyValue("--song-title-scale")) || 1;
        const bounds = songIntroCopy.getBoundingClientRect();
        songIntroMetrics = { baseWidth: heading.getBoundingClientRect().width / current, center: bounds.left + bounds.width / 2 };
    }
    const { baseWidth, center } = songIntroMetrics;
    const viewportWidth = document.documentElement.clientWidth;
    const circleRadius = lerp(6, Math.hypot(window.innerWidth, window.innerHeight) * 0.54, shrinkStart);
    const available = Math.min(viewportWidth * 0.92, 2 * Math.min(center - 16, viewportWidth - center - 16), circleRadius * 2 - 32);
    return Math.max(0.01, (available - 2) / Math.max(1, baseWidth));
}

function placeSongIntroScale() {
    if (!songIntroCopy || !songIntro) return;
    const open = songOpenBounds();
    const openTop = open ? open.top + window.scrollY : 0;
    const travel = open ? Math.max(1, open.height - window.innerHeight) : 1;
    const bloomT = open ? clamp((window.scrollY - openTop) / travel, 0, 1) : 1;
    const shrinkStart = 0.46;
    let t = clamp((bloomT - shrinkStart) / (1 - shrinkStart), 0, 1);
    if (!open || open.bottom <= 0) t = 1;
    const eased = t * t * (3 - 2 * t);
    const maximum = songIntroMaxScale(shrinkStart);
    // 좁은 화면도 한 줄을 유지하면서 시작 크기보다 작아지도록 한다.
    const settled = Math.min(1, maximum * 0.85);
    const scale = lerp(maximum, settled, eased);
    gsap.set(songIntroCopy, {
        scale: 1,
        "--song-title-scale": scale
    });
}

// 흰 원이 커지는 동안 제목을 body로 옮긴다. 부모의 잘림·고정 좌표 간섭을 피한 뒤 복원.
function paintSong() {
    if (!songScroll || !songIntro || !songPlayer || reduceMotion) return;
    const open = songOpenBounds();
    const openTop = open ? open.top + window.scrollY : 0;
    const travel = open ? Math.max(1, open.height - window.innerHeight) : 1;
    const bloomT = open ? clamp((window.scrollY - openTop) / travel, 0, 1) : 0;
    const dotX = scrollDot ? Number(gsap.getProperty(scrollDot, "x")) : 0;
    const dotY = scrollDot ? Number(gsap.getProperty(scrollDot, "y")) : 0;
    const dotAtCenter = Math.abs(dotX - window.innerWidth / 2) < 4 && Math.abs(dotY - window.innerHeight / 2) < 4;
    const covering = open && open.bottom > 0 && bloomT > 0 && dotAtCenter && Number(gsap.getProperty(scrollDot, "opacity")) > 0.5;
    if (covering) {
        if (!songIntroHold && songIntroPin) {
            songIntroHold = document.createElement("div");
            songIntroHold.className = "song-intro-hold";
            songIntroHold.setAttribute("aria-hidden", "true");
            songIntroHold.style.height = `${songIntro.getBoundingClientRect().height}px`;
            songIntroPin.insertBefore(songIntroHold, songIntro);
        }
        if (songIntro.parentElement !== document.body) {
            document.body.appendChild(songIntro);
            songIntroMetrics = null;
        }
        songIntro.classList.add("is-cover");
        gsap.set(songIntro, {
            xPercent: -50,
            yPercent: -50,
            y: 0,
            opacity: 1,
            clipPath: `circle(${scrollDotRadius}px at 50% 50%)`
        });
        placeSongIntroScale();
        return;
    }
    if (songIntroPin && songIntroHold) {
        songIntroPin.insertBefore(songIntro, songIntroHold);
        songIntroHold.remove();
        songIntroHold = null;
        songIntroMetrics = null;
    } else if (songIntroPin && songIntro.parentElement !== songIntroPin) {
        songIntroPin.appendChild(songIntro);
    }
    if (scrollDot && open && open.bottom <= 0) hideScrollExit();
    if (songIntro.classList.contains("is-cover")) {
        songIntro.classList.remove("is-cover");
        songIntroMetrics = null;
        gsap.set(songIntro, { clearProps: "transform,clipPath,opacity" });
    }
    placeSongIntroScale();
}

function initSong() {
    if (!songTopics || !songVinyl) return;
    songTopics.innerHTML = songCatalog.map((song, index) => `
        <button type="button" class="song-topic${index ? "" : " is-active"}" aria-pressed="${index ? "false" : "true"}">
            <img src="${song.image}" alt="">
            <span>${song.name}</span>
            <b>${song.count}곡</b>
        </button>
    `).join("");
    songTopicButtons = [...songTopics.children];
    songTopicButtons.forEach((button, index) => {
        button.addEventListener("click", () => chooseSong(index));
    });
    if (songSleeve) {
        songSleeve.addEventListener("click", () => {
            if (songOut) tuckSong();
            else ejectSong();
        });
    }
    if (reduceMotion) return;
    paintSong();
    if (songScroll) {
        ScrollTrigger.create({
            trigger: ".scroll-open",
            start: "top bottom",
            endTrigger: ".song-scroll",
            end: "bottom bottom",
            onUpdate: () => compactScrollDraw ? mobileScrollDraw?.schedule() : paintSong()
        });
    }
}

// 제목 교체와 390곡의 첫 정지 지점은 같은 높이를 사용한다.
function songCompactHeight(content) {
    return Math.min(content.offsetHeight, Math.max(200, Math.min(300, window.innerHeight * 0.3)));
}

// pin은 바깥 컨테이너에만 적용한다. 안쪽 content를 움직여야 역방향 재진입 때 튀지 않는다.
function initSongMix() {
    const content = document.querySelector(".song-content");
    const pin = content?.closest(".song-content-pin");
    const title = content?.querySelector(".song-mix-head h3");
    const player = content?.querySelector(".song-player");
    const rest = content ? [...content.querySelectorAll(".song-mix-date, .song-mix-card, .song-mix-note")] : [];
    if (!content || !pin || !title || !player || reduceMotion) return;

    content.classList.add("is-two-stop");
    pin.classList.add("is-two-stop-pin");
    const closedHeight = () => songCompactHeight(content);
    const centeredTop = () => (window.innerHeight - closedHeight()) / 2;
    const expandedTop = () => Math.max(12, (window.innerHeight - content.offsetHeight) / 2);
    // 패널을 올린 만큼 다음 섹션 앞의 여백도 줄인다.
    const updateExpandedLift = () => {
        pin.style.setProperty("--song-expanded-lift", `${expandedTop() - centeredTop()}px`);
    };
    updateExpandedLift();
    const compactClip = () => {
        const width = Math.min(content.clientWidth, 880, window.innerWidth * 0.84);
        const inset = (content.clientWidth - width) / 2;
        return `inset(0px ${inset}px ${Math.max(0, content.offsetHeight - closedHeight())}px ${inset}px round 24px)`;
    };
    const timeline = gsap.timeline({
        scrollTrigger: {
            id: "song-content-stops",
            trigger: pin,
            start: () => `top ${centeredTop()}px`,
            end: () => `+=${Math.max(440, Math.min(720, window.innerHeight * 0.65))}`,
            pin,
            pinSpacing: true,
            // 역방향 점프 방지를 위해 anticipatePin을 사용하지 않는다.
            anticipatePin: 0,
            scrub: true,
            invalidateOnRefresh: true,
            onRefreshInit: updateExpandedLift,
            snap: isInAppBrowser ? false : {
                snapTo: progress => {
                    // 아래로 스크롤할 때만 두 지점에 스냅한다.
                    if (timeline.scrollTrigger.direction < 0) return progress;
                    if (progress <= 0.015 || progress >= 0.985) return Math.round(progress);
                    return progress < 0.22 ? 0.14 : progress < 0.94 ? 0.86 : 1;
                },
                delay: 0.1,
                duration: { min: 0.12, max: 0.24 },
                ease: "power2.out",
                inertia: false
            }
        }
    });

    // 0~0.22: 중앙의 숫자 정지 / 0.22~0.72: 이동·펼침 / 이후: 펼친 패널 정지
    timeline.addLabel("number", 0.14);
    timeline.fromTo(content, { y: 0, clipPath: compactClip }, {
        y: () => expandedTop() - centeredTop(),
        clipPath: "inset(0px 0px 0px 0px round 32px)",
        duration: 0.5,
        ease: "power2.inOut"
    }, 0.22);
    timeline.fromTo(title, {
        x: () => content.clientWidth / 2 - title.offsetLeft - title.offsetWidth / 2,
        y: () => closedHeight() / 2 - title.offsetTop - title.offsetHeight / 2
    }, {
        x: 0,
        y: 0,
        duration: 0.4,
        ease: "power2.inOut"
    }, 0.22);
    timeline.fromTo(rest, { autoAlpha: 0, y: 20 }, {
        autoAlpha: 1,
        y: 0,
        duration: 0.18,
        stagger: 0.04,
        ease: "power2.out"
    }, 0.4);
    timeline.fromTo(player, { autoAlpha: 0, y: 28 }, {
        autoAlpha: 1,
        y: 0,
        duration: 0.22,
        ease: "power2.out"
    }, 0.5);
    timeline.addLabel("expanded", 0.86);
    timeline.set({}, {}, 1);
}

// is-song-handoff가 제목과 390곡 패널을 겹쳐 배치한다.
function initSongIntroFold() {
    const content = document.querySelector(".song-content");
    const pin = content?.closest(".song-content-pin");
    const fold = document.querySelector(".song-intro-fold");
    if (!content || !pin || !fold || !songStage || reduceMotion) return;

    songStage.classList.add("is-song-handoff");
    const timeline = gsap.timeline({
        scrollTrigger: {
            trigger: pin,
            start: "top 85%",
            end: () => `top ${(window.innerHeight - songCompactHeight(content)) / 2}px`,
            scrub: 0.35,
            invalidateOnRefresh: true
        }
    });
    timeline.fromTo(fold, { autoAlpha: 1 }, {
        autoAlpha: 0,
        duration: 0.35,
        ease: "power1.out"
    }, 0.65);
    timeline.fromTo(content, { autoAlpha: 0 }, {
        autoAlpha: 1,
        duration: 0.35,
        ease: "power1.out"
    }, 0.1);
}

// 08. CLASS: 이용 절차, 소개 영상, 종류별 표
// ---------------------------------------------------------------------------
// 이용 절차는 1/3, 제목은 전체가 화면에 들어오면 표시한다.
function initClassReveal() {
    const section = document.querySelector(".class-section");
    if (!section) return;
    section.classList.add("is-scroll-reveal");
    section.querySelectorAll(".class-intro, .class-section-heading, .class-steps").forEach(block => {
        const sync = self => block.classList.toggle("is-visible", window.scrollY >= self.start);
        ScrollTrigger.create({
            trigger: block.offsetParent,
            start: () => {
                const height = Math.min(block.offsetHeight, sceneViewportHeight());
                const reveal = block.offsetTop + height * (block.matches(".class-steps") ? 1 / 3 : 1);
                return `top+=${reveal} bottom`;
            },
            end: "max",
            onEnter: sync,
            onLeaveBack: sync,
            onRefresh: sync
        });
    });
}

function initClassContentReveal() {
    if (reduceMotion) return;

    const card = document.querySelector(".class-video-card");
    if (card) {
        card.classList.add("is-unfolding");
        const unfold = gsap.timeline({
            scrollTrigger: {
                trigger: card,
                start: "center 90%",
                end: "center 55%",
                scrub: 0.4,
                invalidateOnRefresh: true
            }
        });
        unfold.fromTo(card, {
            clipPath: "inset(calc(50% - 2px) 0 calc(50% - 2px) 0)"
        }, {
            clipPath: "inset(calc(0% - 0px) 0 calc(0% - 0px) 0)",
            duration: 1,
            ease: "power2.inOut"
        }, 0);
        unfold.fromTo(card, {
            "--class-unfold-line-opacity": 1
        }, {
            "--class-unfold-line-opacity": 0,
            duration: 0.45,
            ease: "none"
        }, 0.12);
        unfold.fromTo(card.querySelectorAll(".class-video-copy > *, .class-video-preview"), {
            autoAlpha: 0,
            y: 18
        }, {
            autoAlpha: 1,
            y: 0,
            duration: 0.65,
            ease: "power2.out"
        }, 0.22);

        const types = document.querySelector(".class-types");
        if (types) {
            // 영상이 펼쳐진 뒤 CLASS 제목과 표를 표시한다.
            unfold.fromTo(types, { autoAlpha: 0 }, {
                autoAlpha: 1,
                duration: 0.3,
                ease: "power2.out"
            }, 1);
        }
    }

    // rowspan으로 묶인 종류 이름과 행들은 함께 표시한다.
    document.querySelectorAll(".class-table > tbody").forEach(group => {
        gsap.fromTo(group.querySelectorAll("th, td"), {
            autoAlpha: 0,
            y: 28
        }, {
            autoAlpha: 1,
            y: 0,
            ease: "power2.out",
            scrollTrigger: {
                trigger: group,
                start: "top 90%",
                end: "top 72%",
                scrub: 0.3,
                invalidateOnRefresh: true
            }
        });
    });
}

// 클래스는 최대 3개 선택. 영상 재생은 dialog의 열기·닫기에 맞춘다.
function initClassSection() {
    initClassReveal();
    initClassContentReveal();

    const choices = [...document.querySelectorAll('.class-choice-grid input[type="checkbox"]')];
    const updateChoices = () => {
        const atLimit = choices.filter(input => input.checked).length >= 3;
        choices.forEach(input => {
            input.disabled = atLimit && !input.checked;
        });
    };
    choices.forEach(input => input.addEventListener("change", updateChoices));
    updateChoices();

    const opener = document.querySelector("#classVideoOpen");
    const dialog = document.querySelector("#classVideoDialog");
    const video = document.querySelector("#classVideo");
    const close = document.querySelector("#classVideoClose");
    if (!opener || !dialog || !video || !close || typeof dialog.showModal !== "function") return;

    opener.addEventListener("click", event => {
        event.preventDefault();
        if (songOut) tuckSong();
        dialog.showModal();
        document.documentElement.classList.add("class-video-open");
        video.src = opener.href;
        video.play().catch(() => {
            // 자동 재생이 제한된 경우 영상의 기본 재생 버튼으로 시작할 수 있다.
        });
    });
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
        if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", () => {
        video.pause();
        video.removeAttribute("src");
        video.load();
        document.documentElement.classList.remove("class-video-open");
    });
}

// 09. 주요 학습자료: 일반 스크롤 목록과 상세 탭
// ---------------------------------------------------------------------------
// 일반 스크롤 목록. 현재 항목 강조와 상세 탭을 관리한다.
function initLearningMaterials() {
    const section = document.querySelector(".materials-section");
    if (!section) return;
    const items = [...section.querySelectorAll(".materials-item")];
    const current = section.querySelector("#materialsCurrent");
    let activeIndex = -1;

    items.forEach(item => {
        const tablist = item.querySelector(".materials-tabs");
        if (!tablist) return;
        const tabs = [...tablist.querySelectorAll('[role="tab"]')];
        const panels = [...item.querySelectorAll('[role="tabpanel"]')];
        const selectTab = index => {
            tabs.forEach((tab, tabIndex) => {
                const selected = tabIndex === index;
                tab.setAttribute("aria-selected", String(selected));
                tab.tabIndex = selected ? 0 : -1;
                panels[tabIndex].hidden = !selected;
            });
        };
        item.classList.add("has-material-tabs");
        tablist.hidden = false;
        tabs.forEach((tab, index) => {
            tab.addEventListener("click", () => selectTab(index));
            tab.addEventListener("keydown", event => {
                let next = index;
                if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
                else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
                else if (event.key === "Home") next = 0;
                else if (event.key === "End") next = tabs.length - 1;
                else return;
                event.preventDefault();
                selectTab(next);
                tabs[next].focus();
            });
        });
        selectTab(0);
    });

    const activate = index => {
        if (index === activeIndex) return;
        activeIndex = index;
        items.forEach((item, itemIndex) => {
            item.classList.toggle("is-active", itemIndex === index);
        });
        current.textContent = String(index + 1).padStart(2, "0");
    };

    activate(0);
    items.forEach((item, index) => {
        ScrollTrigger.create({
            trigger: item,
            start: "top 45%",
            end: "bottom 45%",
            onEnter: () => activate(index),
            onEnterBack: () => activate(index)
        });

        revealOnScroll(item, { distance: 18, duration: 0.45, autoAlpha: true });
    });
}

// 10. 동기부여 이벤트: 고정 메뉴, 현재 항목, 본문 등장 효과
// ---------------------------------------------------------------------------
// 이벤트 내용은 HTML에서 관리한다.
function initMotivationEvents() {
    const section = document.querySelector(".events-section");
    if (!section) return;
    const cards = [...section.querySelectorAll(".events-card")];
    const links = [...section.querySelectorAll(".events-nav a")];
    const navigation = section.querySelector(".events-navigation");
    let cardTops = [];
    let navigationHeight = 0;
    let activeIndex = -1;
    const activate = index => {
        if (index === activeIndex) return;
        activeIndex = index;
        links.forEach((link, linkIndex) => {
            if (linkIndex === index) link.setAttribute("aria-current", "true");
            else link.removeAttribute("aria-current");
        });
    };
    const updateCurrent = () => {
        // 제목이 고정 메뉴 아래에 도착하면 현재 항목을 바꾼다.
        const line = window.scrollY + navigationHeight + 25;
        let index = 0;
        cardTops.forEach((top, cardIndex) => {
            if (top <= line) index = cardIndex;
        });
        activate(index);
    };
    const refreshNavigation = () => {
        // 두 줄 메뉴의 높이도 링크 이동 여백에 반영한다.
        navigationHeight = navigation.offsetHeight;
        section.style.setProperty("--events-nav-height", `${navigationHeight}px`);
        cardTops = cards.map(card => card.getBoundingClientRect().top + window.scrollY);
        updateCurrent();
    };
    refreshNavigation();
    // 메뉴 높이는 scroll-margin-top으로 반영. 모션 감소 설정에서는 즉시 이동한다.
    bindSectionLinks(links, link => cards.find(card => `#${card.id}` === link.hash));
    ScrollTrigger.create({
        trigger: section,
        start: "top bottom",
        end: "bottom top",
        onUpdate: updateCurrent,
        onRefresh: refreshNavigation
    });

    cards.forEach(card => {
        revealOnScroll(card.querySelectorAll("h3, .events-copy p, .events-artwork"), {
            trigger: card,
            distance: 20,
            duration: 0.5,
            stagger: 0.08,
            start: "top 90%",
            autoAlpha: true
        });
    });
}

// 11. 회비 안내: 기간 선택, 금액 전환, 스크롤 등장 효과
// ---------------------------------------------------------------------------
function initMembership() {
    const section = document.querySelector(".membership-section");
    if (!section) return;
    const options = [...section.querySelectorAll('input[name="membership-period"]')];
    const selected = options.find(option => option.checked);
    if (!selected) return;

    const numberFormat = new Intl.NumberFormat("ko-KR");
    const months = section.querySelector("#membershipMonths");
    const days = section.querySelector("#membershipDays");
    const original = section.querySelector("#membershipOriginal");
    const discount = section.querySelector("#membershipDiscount");
    const announcement = section.querySelector("#membershipAnnouncement");
    const total = section.querySelector("#membershipTotal");
    const monthly = section.querySelector("#membershipMonthly");
    const saving = section.querySelector("#membershipSaving");

    // 회비는 HTML의 data-*에서 읽는다. 월 환산액은 총액 ÷ 개월 수를 원 단위 반올림.
    const amountsFor = option => {
        const price = Number(option.dataset.price);
        return {
            total: price,
            monthly: Math.round(price / Number(option.value)),
            saving: Number(option.dataset.original) - price
        };
    };
    const amounts = amountsFor(selected);
    const renderAmounts = () => {
        total.textContent = numberFormat.format(Math.round(amounts.total));
        monthly.textContent = numberFormat.format(Math.round(amounts.monthly));
        saving.textContent = numberFormat.format(Math.round(amounts.saving));
    };
    const selectPeriod = (option, announce = true) => {
        const next = amountsFor(option);
        months.textContent = option.value;
        days.textContent = `${option.dataset.days}일 이용`;
        original.hidden = option.dataset.discount === "0";
        original.textContent = `${numberFormat.format(Number(option.dataset.original))}원`;
        discount.textContent = option.dataset.discount === "0" ? "기본 요금" : `${option.dataset.discount}% 할인`;

        // 연속 선택 시 이전 금액 트윈을 중단한다.
        gsap.killTweensOf(amounts);
        if (reduceMotion || !announce) {
            Object.assign(amounts, next);
            renderAmounts();
        } else {
            gsap.to(amounts, {
                ...next,
                duration: 0.45,
                ease: "power2.out",
                onUpdate: renderAmounts
            });
        }

        // 스크린 리더에는 애니메이션 중간값이 아닌 최종 금액을 알린다.
        if (announce) {
            announcement.textContent = `${option.value}개월, ${option.dataset.days}일 이용. 총 ${numberFormat.format(next.total)}원, 월 환산 ${numberFormat.format(next.monthly)}원, 할인액 ${numberFormat.format(next.saving)}원.`;
        }
    };
    selectPeriod(selected, false);
    // 라디오의 기본 Tab·방향키 동작을 사용한다.
    options.forEach(option => option.addEventListener("change", () => selectPeriod(option)));

    if (reduceMotion) return;
    // 각 블록이 화면에 들어올 때 표시한다.
    // visibility를 유지해야 화면 밖의 라디오와 링크에도 키보드로 접근할 수 있다.
    section.querySelectorAll(".membership-header, .membership-option, .membership-summary, .membership-note").forEach(block => {
        revealOnScroll(block);
    });
}

// 12. 가족 사용
// ---------------------------------------------------------------------------
function initFamily() {
    const section = document.querySelector(".family-section");
    if (!section || reduceMotion) return;

    // 블록별로 진입할 때 표시한다. 화면 고정 없이 다음 내용으로 이어진다.
    section.querySelectorAll(".family-header, .family-copy, .family-figure, .family-detail").forEach(block => {
        const illustration = block.classList.contains("family-figure");
        revealOnScroll(block, {
            distance: illustration ? 32 : 24,
            duration: illustration ? 0.75 : 0.55
        });
    });
}

// 13. 주요 수상: 연도 탐색, 사진 전환, 원본 이미지 보기
// ---------------------------------------------------------------------------
function initAwardsIntro(section) {
    const intro = section.querySelector(".awards-cinematic");
    if (!intro || reduceMotion) return;
    const stage = intro.querySelector(".awards-cinematic-stage");
    const copy = intro.querySelector(".awards-cinematic-copy");
    const reels = [...intro.querySelectorAll(".awards-word-reel")];
    const frames = reels.map(reel => [...reel.querySelectorAll("image")]);
    // SVG에 배치된 24개 썸네일을 원본 목록으로 사용한다. 각 열은 네 프레임을 재활용한다.
    const thumbnails = [...new Set(frames.flat().map(image => image.getAttribute("href")))];
    const reelState = { frame: 0 };
    const reelFrames = [];
    const renderReels = () => {
        reels.forEach((reel, column) => {
            const position = reelState.frame * (1 + column * 0.045) + column * 0.17;
            const frame = Math.floor(position);
            const offset = (position - frame) * 160;
            reel.setAttribute("transform", `translate(0 ${-offset})`);
            if (reelFrames[column] === frame) return;
            reelFrames[column] = frame;
            frames[column].forEach((image, row) => {
                const source = thumbnails[(frame + column * 4 + row) % thumbnails.length];
                if (image.getAttribute("href") !== source) image.setAttribute("href", source);
            });
        });
    };
    section.classList.add("has-awards-cinematic");
    renderReels();

    // 스크롤로 프레임을 넘긴다. 역방향에서도 같은 썸네일과 위치로 돌아간다.
    const timeline = gsap.timeline({
        scrollTrigger: {
            id: "awards-intro",
            trigger: intro,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.45,
            invalidateOnRefresh: true
        }
    });
    timeline.fromTo(reelState, { frame: 0 }, { frame: 24, duration: 0.82, ease: "none", onUpdate: renderReels }, 0);
    timeline.fromTo(copy, { opacity: 0.65, scale: 1.22 }, {
        opacity: 1,
        scale: 1,
        duration: 0.24,
        ease: "power2.out"
    }, 0);
    // 릴이 끝날 때까지 문구를 유지하고, 마지막 페이드 직후 본문으로 이어진다.
    timeline.to(copy, { opacity: 0, scale: 1.12, duration: 0.18, ease: "power2.inOut" }, 0.82);
    timeline.fromTo(stage, { opacity: 1 }, { opacity: 0, duration: 0.18, ease: "none" }, 0.82);
}

function initAwards() {
    const section = document.querySelector(".awards-section");
    if (!section) return;
    initAwardsIntro(section);
    const chapters = [...section.querySelectorAll(".awards-chapter")];
    const links = [...section.querySelectorAll(".awards-nav a")];
    const rail = section.querySelector(".awards-rail");
    const year = section.querySelector(".awards-current-year");
    const compact = window.matchMedia("(max-width: 900px)");
    let chapterBounds = [];
    let railHeight = 0;
    let activeIndex = -1;

    const activate = index => {
        if (index === activeIndex) return;
        activeIndex = index;
        links.forEach((link, linkIndex) => {
            if (linkIndex === index) link.setAttribute("aria-current", "true");
            else link.removeAttribute("aria-current");
        });
        year.textContent = chapters[index].dataset.year;
        gsap.killTweensOf(year);
        if (!reduceMotion && !compact.matches) {
            gsap.fromTo(year, { opacity: 0, yPercent: 80 }, {
                opacity: 1,
                yPercent: 0,
                duration: 0.5,
                ease: "power3.out"
            });
        }
    };
    const updateCurrent = () => {
        const line = window.scrollY + Math.max(compact.matches ? railHeight + 25 : 0, Math.min(window.innerHeight * 0.35, 320));
        let current = 0;
        chapterBounds.forEach((bounds, index) => {
            if (bounds.top <= line) current = index;
        });
        // 하단 여백이 없어도 마지막 수상 기록이 모두 보이면 마지막 연도를 선택한다.
        if (chapterBounds[chapterBounds.length - 1]?.bottom <= window.scrollY + window.innerHeight + 1) {
            current = chapters.length - 1;
        }
        activate(current);
    };
    const refresh = () => {
        railHeight = rail.offsetHeight;
        section.style.setProperty("--awards-nav-height", `${railHeight}px`);
        chapterBounds = chapters.map(chapter => {
            const rect = chapter.getBoundingClientRect();
            return { top: rect.top + window.scrollY, bottom: rect.bottom + window.scrollY };
        });
        updateCurrent();
    };
    refresh();
    ScrollTrigger.create({
        trigger: section,
        start: "top bottom",
        end: "bottom top",
        onUpdate: updateCurrent,
        onRefresh: refresh
    });

    bindSectionLinks(links, (link, index) => chapters[index]);

    const dialog = section.querySelector("#awardsDialog");
    const dialogImage = section.querySelector("#awardsDialogImage");
    const dialogTitle = section.querySelector("#awardsDialogTitle");
    if (dialog && typeof dialog.showModal === "function") {
        section.querySelectorAll(".awards-photo").forEach(button => {
            button.addEventListener("click", () => {
                const image = button.querySelector("img");
                const entry = button.closest(".awards-entry");
                dialogTitle.textContent = `${entry.querySelector(".awards-entry-year").textContent} · ${entry.querySelector(".awards-entry-title").textContent}`;
                dialogImage.src = image.currentSrc || image.src;
                dialogImage.alt = image.alt;
                dialog.showModal();
                document.documentElement.classList.add("awards-image-open");
            });
        });
        dialog.querySelector(".awards-dialog-close").addEventListener("click", () => dialog.close());
        dialog.addEventListener("click", event => {
            if (event.target === dialog) dialog.close();
        });
        dialog.addEventListener("close", () => {
            document.documentElement.classList.remove("awards-image-open");
            dialogImage.removeAttribute("src");
        });
    }

    if (reduceMotion) return;
    gsap.fromTo(section.querySelectorAll(".awards-title-line > span"), { yPercent: 110 }, {
        yPercent: 0,
        duration: 0.9,
        stagger: 0.12,
        ease: "power3.out",
        scrollTrigger: { trigger: section.querySelector(".awards-header"), start: "top bottom", toggleActions: "play none none reverse" }
    });

    // 사진은 스크롤 위치에 맞춰 천천히 정렬한다. 바깥 버튼은 고정해 좌표와 키보드 초점을 유지한다.
    section.querySelectorAll(".awards-photo").forEach(button => {
        gsap.fromTo(button.querySelector(".awards-photo-media"), { opacity: 0.55, yPercent: 9, scale: 1.08 }, {
            opacity: 1,
            yPercent: 0,
            scale: 1,
            ease: "none",
            scrollTrigger: { trigger: button, start: "top 92%", end: "top 48%", scrub: 0.5 }
        });
    });
    section.querySelectorAll(".awards-chapter-header, .awards-caption, .awards-entry--text").forEach(block => {
        revealOnScroll(block, { distance: 20, duration: 0.6, start: "top 94%" });
    });
}

// 14. 실행 순서
// ---------------------------------------------------------------------------
// 설립자 소개(section14)는 정적 콘텐츠이므로 별도 초기화가 필요 없다.
// 동요 겹침 설정 → 고정 구간 생성 → 선 좌표 측정 순서를 유지할 것.
initHero();
initPrinciplesIntro();
initPrinciplesToggles();
initInterviews();
initResizeRestoration();
initStories();
initSong();
initSongIntroFold();
initSongMix();
initScrollDraw();
initClassSection();
initLearningMaterials();
initMotivationEvents();
initMembership();
initFamily();
initAwards();
initSectionNavigation();
