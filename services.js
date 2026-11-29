(function () {
  'use strict';

  var services = Array.isArray(window.SERVICES_DATA) ? window.SERVICES_DATA : [];
  if (!services.length) return;
  var root = document.body;
  var isNestedServicePage = !!(root && root.classList.contains('service-page'));
  var offerConfig = (window.SITE_CONFIG && window.SITE_CONFIG.primaryOffer) || {};
  var offerLabel = String(offerConfig.label || 'Get a Free Quote').trim();

  function byId(id) {
    return document.getElementById(id);
  }

  function withBase(path) {
    if (isNestedServicePage) {
      return '../' + String(path || '').replace(/^\//, '');
    }
    return String(path || '');
  }

  function iconMarkup(type) {
    if (type === 'shield') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3l8 4v6c0 5-3.2 7.8-8 9-4.8-1.2-8-4-8-9V7l8-4z"></path><path d="M9 12l2 2 4-4"></path></svg>';
    }
    if (type === 'projects') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 19h16"></path><path d="M5 19V7l7-4 7 4v12"></path><path d="M9 12h6"></path></svg>';
    }
    if (type === 'plan') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 6h16"></path><path d="M4 12h16"></path><path d="M4 18h10"></path><path d="M17 17l2 2 3-3"></path></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>';
  }

  function serviceConsultationHref(service) {
    var params = new URLSearchParams();
    if (service && service.slug) params.set('service', service.slug);
    params.set('source', isNestedServicePage ? 'service_page' : 'services_hub');
    params.set('autostart', '1');
    return withBase('/free-consultation?' + params.toString());
  }

  function serviceCtaLabel(service) {
    var labels = {
      'landscape-design': 'Plan my landscape project',
      'hardscaping': 'Plan my hardscape project',
      'outdoor-kitchens': 'Plan my outdoor kitchen',
      'fire-features': 'Plan my fire feature',
      'artificial-turf': 'Plan my turf project',
      'irrigation': 'Plan my irrigation fix',
      'desert-landscaping': 'Plan my desert yard',
      'outdoor-lighting': 'Plan my lighting layout',
      'pergola-shade': 'Plan my shade structure'
    };

    return labels[service && service.slug] || offerLabel;
  }

  function serviceGalleryQuoteHref(service, item) {
    var params = new URLSearchParams();
    if (service && service.slug) params.set('service', service.slug);
    params.set('source', 'service_gallery');
    params.set('autostart', '1');
    if (item && item.label) params.set('selected_project_label', item.label);
    if (item && item.src) params.set('selected_image', item.src);
    return withBase('/free-consultation?' + params.toString());
  }

  function servicePortfolioHref(service) {
    return withBase('portfolio?service=' + encodeURIComponent(service.slug));
  }

  function normalizePath(path) {
    if (!path) return '';
    return path.replace(/^\.\//, '').replace(/^\//, '');
  }

  function normalizeDisplayPath(path) {
    var value = String(path || '').trim();
    if (!value) return value;
    if (/^(https?:)?\/\//i.test(value) || value.charAt(0) === '#') return value;
    return withBase(value);
  }

  function buildProofMarkup() {
    var items = Array.isArray(window.SERVICE_PROOF_ITEMS) ? window.SERVICE_PROOF_ITEMS : [];
    return items.map(function (item) {
      return '' +
        '<article class="service-proof__item">' +
        '  <p>' + item.label + '</p>' +
        '</article>';
    }).join('');
  }

  function sourceSetForImage(path) {
    var normalized = String(path || '').replace(/^\.\//, '').replace(/^\//, '');
    var match = normalized.match(/\.([a-z0-9]+)$/i);
    if (!match) return { avif: '', fallback: '' };
    var ext = match[1].toLowerCase();
    var base = normalized.slice(0, -1 * (ext.length + 1));
    return {
      avif: withBase(base + '-640.avif'),
      fallback: withBase(normalized)
    };
  }

  function injectFaqSchema(service) {
    if (!service || !Array.isArray(service.faqs) || !service.faqs.length) return;

    var schema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: service.faqs.map(function (item) {
        return {
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.a
          }
        };
      })
    };

    var existing = document.getElementById('service-faq-schema');
    if (existing) existing.remove();
    var script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'service-faq-schema';
    script.text = JSON.stringify(schema);
    document.head.appendChild(script);
  }

  function buildServiceStoryMarkup(service, options) {
    if (!service || !service.featuredProject) return '';

    var story = service.featuredProject;
    var isHub = !!(options && options.isHub);
    var eyebrow = isHub ? '  <p class="service-story-card__eyebrow">' + service.title + '</p>' : '';
    var detailLinkLabel = isHub ? 'See the ' + service.title.toLowerCase() + ' page' : 'See example projects';
    var detailLinkHref = isHub ? normalizeDisplayPath(service.path) : servicePortfolioHref(service);

    return '' +
      '<article class="service-story-card reveal reveal--scale">' +
      eyebrow +
      '  <h3>' + story.title + '</h3>' +
      '  <p class="service-story-card__location">' + story.location + ' &middot; Example project</p>' +
      '  <ul class="service-story-card__meta">' +
      '    <li><strong>Scope:</strong> ' + story.scope + '</li>' +
      '    <li><strong>Timeline:</strong> ' + story.timeline + '</li>' +
      '  </ul>' +
      '  <p class="service-story-card__outcome">' + story.outcome + '</p>' +
      '  <div class="service-story-card__actions">' +
      '    <a class="btn btn--dark" href="' + serviceConsultationHref(service) + '">' + serviceCtaLabel(service) + '</a>' +
      '    <a class="text-link" href="' + detailLinkHref + '">' + detailLinkLabel + ' &rarr;</a>' +
      '  </div>' +
      '</article>';
  }

  function serviceFitItems(service) {
    if (service && Array.isArray(service.goodFit) && service.goodFit.length) {
      return service.goodFit;
    }
    return [
      'You want a clearer plan before comparing contractor quotes.',
      'You need the finished yard to look good and work better day to day.',
      'You want pricing, timing, and next steps explained before work starts.'
    ];
  }

  function servicePlanningItems(service) {
    if (service && Array.isArray(service.planFor) && service.planFor.length) {
      return service.planFor;
    }
    return [
      'Final pricing depends on access, existing conditions, finish choices, and total scope.',
      'Photos, rough measurements, and priority areas help the first callback stay specific.',
      'Some projects are best phased so the highest-value area gets handled first.'
    ];
  }

  function buildFitList(items) {
    return items.map(function (item) {
      return '<li>' + item + '</li>';
    }).join('');
  }

  function pricingDriversFor(service) {
    var fallback = {
      'landscape-design': [
        'Whether the scope needs concept planning, 3D visuals, construction details, or full design-build coordination.',
        'How many zones need decisions: patio, planting, lighting, irrigation, shade, kitchen, or fire features.',
        'Revision depth, material selections, site measurements, and HOA or permitting requirements.'
      ],
      hardscaping: [
        'Square footage, demo, base depth, drainage correction, edge restraint, and finish material.',
        'Transitions into doors, steps, walls, turf, planting, fire features, kitchens, or existing concrete.',
        'Access, haul-off, grade changes, compaction needs, and whether the patio supports future phases.'
      ],
      'outdoor-kitchens': [
        'Appliance package, utility routing, island size, counter material, and cabinet or masonry style.',
        'Whether the kitchen needs adjacent patio work, shade, lighting, seating, or fire-feature coordination.',
        'Gas, electric, water, drainage, access, and finish choices that affect labor and schedule.'
      ],
      'outdoor-lighting': [
        'Fixture count, transformer capacity, wiring access, control type, and number of lighting zones.',
        'Whether the scope is path safety, patio use, accent lighting, architecture, trees, or full-property coverage.',
        'Existing system condition, trenching access, voltage drop, and future landscape plans.'
      ],
      'pergola-shade': [
        'Structure size, material, footing needs, attachment method, fan or lighting integration, and finish detail.',
        'Sun exposure, roofline relationship, patio layout, drainage, and whether permits or engineering are needed.',
        'Access, demolition, existing slab condition, and coordination with kitchens, seating, or lighting.'
      ],
      'fire-features': [
        'Gas line distance, feature type, finish material, seating layout, ventilation, and ignition controls.',
        'Whether the feature is standalone or tied into pavers, seat walls, kitchens, or full patio redesign.',
        'Access, utility trenching, code clearance, drainage, and surrounding hardscape complexity.'
      ],
      'desert-landscaping': [
        'Plant palette, boulder or rock quantities, irrigation conversion, grading, removals, and lighting tie-ins.',
        'Whether the goal is curb appeal, lower water use, privacy, slope control, or full-yard transformation.',
        'Soil condition, existing irrigation, drainage, HOA rules, and how sparse or lush the final look should feel.'
      ],
      'artificial-turf': [
        'Square footage, turf product, base depth, drainage, seams, edge complexity, and removal work.',
        'Pet use, heat exposure, putting or play areas, and how turf connects to pavers or planting beds.',
        'Existing grass, rock, irrigation, concrete, grade changes, and access for base material.'
      ],
      irrigation: [
        'Zone count, valve access, controller needs, water pressure, drip conversion, and system condition.',
        'Whether the scope is troubleshooting, retrofit, new planting support, or full system redesign.',
        'Plant types, sun exposure, runoff, leaks, trenching access, and compatibility with future landscape work.'
      ]
    };
    return service && Array.isArray(service.pricingDrivers) && service.pricingDrivers.length
      ? service.pricingDrivers
      : (fallback[service.slug] || [
        'Final price depends on scope, access, finish choices, and existing site conditions.',
        'Photos and rough measurements help narrow the first realistic planning range.',
        'The best quote separates must-have work from later-phase upgrades.'
      ]);
  }

  function quotePrepFor(service) {
    var fallback = {
      'landscape-design': [
        'Photos from each corner of the yard and from the main indoor view looking out.',
        'A must-have list, a nice-to-have list, and any style references you already like.',
        'Timing, HOA, access, drainage, or budget limits that should shape the first design direction.'
      ],
      hardscaping: [
        'Approximate patio or walkway dimensions and photos of existing concrete, steps, slopes, and gates.',
        'How the area will be used: dining, lounge, fire, kitchen, pool access, or daily walkway.',
        'Any cracking, pooling water, grade problems, or transitions that already bother you.'
      ],
      'outdoor-kitchens': [
        'Desired appliances and whether gas, electric, or water already exists nearby.',
        'Photos of the patio, utility area, seating zone, and shade conditions.',
        'How you host: quick grilling, full meals, bar seating, prep space, or weekend entertaining.'
      ],
      'outdoor-lighting': [
        'A few dusk or night photos showing dark paths, patios, entries, trees, or feature areas.',
        'Whether you have an existing transformer, timer, or low-voltage wiring.',
        'The main goal: safety, curb appeal, patio comfort, feature accents, or all of the above.'
      ],
      'pergola-shade': [
        'Photos of the patio, roofline, sun direction, and any slab or footing area.',
        'Desired use: dining shade, lounge comfort, grill cover, fans, lighting, or visual structure.',
        'Any HOA, permit, material, color, or attachment constraints you already know.'
      ],
      'fire-features': [
        'Where the feature should sit and whether gas is already available nearby.',
        'Preferred style: fire pit, fireplace, linear feature, seat-wall integration, or lounge zone.',
        'Photos of surrounding patio, furniture plan, shade, drainage, and access.'
      ],
      'desert-landscaping': [
        'Photos of the current planting, irrigation, rock, turf, slopes, and sun exposure.',
        'Whether the goal is lower water use, better curb appeal, privacy, color, or less maintenance.',
        'Plants or looks you like, plus anything you definitely want removed.'
      ],
      'artificial-turf': [
        'Approximate turf area and photos of edges, gates, slopes, irrigation, and adjacent surfaces.',
        'How the turf will be used: pets, kids, putting, curb appeal, or low-maintenance green.',
        'Whether old grass, rock, concrete, or sprinklers need removal or adjustment.'
      ],
      irrigation: [
        'Photos or notes showing dry spots, runoff, leaks, controller location, and valve areas.',
        'What changed recently: new plants, dead plants, high water bills, pressure issues, or uneven coverage.',
        'Whether irrigation is standalone or part of planting, turf, or full landscape work.'
      ]
    };
    return service && Array.isArray(service.quotePrep) && service.quotePrep.length
      ? service.quotePrep
      : (fallback[service.slug] || [
        'Photos of the area from a few angles.',
        'A rough budget range, timeline, and must-have outcome.',
        'Any access, HOA, drainage, utility, or maintenance constraints.'
      ]);
  }

  function buildServiceQuoteGuideMarkup(service) {
    return '' +
      '<div class="service-quote-guide reveal" id="service-quote-guide">' +
      '<article class="service-quote-guide__panel service-quote-guide__panel--dark">' +
      '  <h3>What Changes ' + service.title + ' Pricing</h3>' +
      '  <ul>' + buildFitList(pricingDriversFor(service).slice(0, 3)) + '</ul>' +
      '</article>' +
      '<article class="service-quote-guide__panel">' +
      '  <h3>What Helps Us Respond Faster</h3>' +
      '  <ul>' + buildFitList(quotePrepFor(service).slice(0, 3)) + '</ul>' +
      '  <a class="text-link" href="' + serviceConsultationHref(service) + '">' + offerLabel + ' &rarr;</a>' +
      '</article>' +
      '</div>';
  }

  /* The cards that follow the Scope and Deliverables list: typical range, fit,
     quote guide and proof blurbs. scripts/render-service-pages.js writes this
     same markup into each services/*.html page so nothing shifts after load. */
  function buildServiceCardsMarkup(service) {
    if (!service || !service.typicalRange) return '';
    var markup = '' +
      '<div class="service-range reveal" id="service-typical-range">' +
      '<div class="service-range__intro">' +
      '  <h3>Typical Project Range</h3>' +
      '</div>' +
      '<div class="service-range__content">' +
      '  <p class="service-range__value">' + service.typicalRange + '</p>' +
      '  <p class="service-range__note">Final pricing depends on scope and site conditions.</p>' +
      '</div>' +
      '</div>' +
      '<div class="service-fit reveal" id="service-fit">' +
      '<article class="service-fit__panel">' +
      '  <h3>Good fit if</h3>' +
      '  <ul>' + buildFitList(serviceFitItems(service)) + '</ul>' +
      '</article>' +
      '<article class="service-fit__panel">' +
      '  <h3>Plan for</h3>' +
      '  <ul>' + buildFitList(servicePlanningItems(service)) + '</ul>' +
      '</article>' +
      '</div>' +
      buildServiceQuoteGuideMarkup(service);
    if (Array.isArray(service.proofBlurbs) && service.proofBlurbs.length) {
      markup += '<div class="service-proof-blurbs reveal">' +
        service.proofBlurbs.map(function (item) {
          return '' +
            '<article class="service-proof-blurbs__item">' +
            '  <p>' + item + '</p>' +
            '</article>';
        }).join('') +
        '</div>';
    }
    return markup;
  }

  function buildServiceGalleryMarkup(service) {
    return service.gallery.map(function (item) {
      var sourceSet = sourceSetForImage(item.src);
      return '' +
        '<a class="service-gallery__item" href="' + serviceGalleryQuoteHref(service, item) + '" aria-label="Request a project like ' + item.label + '">' +
        '  <picture>' +
        '    <source type="image/avif" srcset="' + sourceSet.avif + '" />' +
        '    <img src="' + sourceSet.fallback + '" alt="' + item.alt + '" title="' + item.alt + '" loading="lazy" decoding="async" sizes="(max-width: 768px) 100vw, 33vw" width="' + item.width + '" height="' + item.height + '" />' +
        '  </picture>' +
        '  <span class="service-gallery__chip">' + item.chip + '</span>' +
        '  <span class="service-gallery__label">' + item.label + '</span>' +
        '</a>';
    }).join('');
  }

  function buildWhatYouGetMarkup(service) {
    return service.whatYouGet.map(function (item) {
      return '<li>' + item + '</li>';
    }).join('');
  }

  function renderHubStories() {
    var ctaSection = document.querySelector('.services-hub-cta');
    if (!ctaSection) return;

    var storyServices = services.filter(function (service) {
      return !!service.featuredProject;
    }).slice(0, 3);

    if (!storyServices.length) return;

    var existing = document.getElementById('services-hub-stories');
    if (existing) existing.remove();

    var section = document.createElement('section');
    section.className = 'service-story-strip service-story-strip--hub';
    section.id = 'services-hub-stories';
    section.innerHTML = '' +
      '<div class="container">' +
      '  <header class="service-block__header reveal reveal--left">' +
      '    <p class="eyebrow">Example projects</p>' +
      '    <h2 class="section-title">How these services come together</h2>' +
      '    <p>Short scope snapshots help homeowners compare service fit before they request a quote.</p>' +
      '  </header>' +
      '  <div class="service-story-grid">' +
      storyServices.map(function (service) {
        return buildServiceStoryMarkup(service, { isHub: true });
      }).join('') +
      '  </div>' +
      '</div>';

    ctaSection.parentNode.insertBefore(section, ctaSection);
  }

  function renderHub() {
    var hubGrid = byId('services-hub-grid');
    var hubProof = byId('service-proof');
    if (!hubGrid) return;
    /* services.html ships this markup pre-rendered (scripts/render-services-hub.js),
       so the page lists every service without JS and does not shift as it loads. */
    if (hubProof && !hubProof.children.length) {
      hubProof.innerHTML = buildProofMarkup();
    }

    if (hubGrid.children.length) {
      renderHubStories();
      return;
    }

    hubGrid.innerHTML = services.map(function (service) {
      var planningRange = service.typicalRange
        ? '<p class="service-card__range"><span>Typical range</span><strong>' + service.typicalRange + '</strong></p>'
        : '';
      return '' +
        '<article class="service-card reveal reveal--scale">' +
        '  <h3>' + service.title + '</h3>' +
        '  <p>' + service.heroSubtext + '</p>' +
        planningRange +
        '  <ul class="service-card__list">' +
        service.whatYouGet.slice(0, 3).map(function (item) {
          return '<li>' + item + '</li>';
        }).join('') +
        '  </ul>' +
        '  <div class="service-card__actions">' +
        '    <a class="btn btn--dark" href="' + serviceConsultationHref(service) + '">' + offerLabel + '</a>' +
        '    <a class="text-link" href="' + service.path + '">View Service Details &rarr;</a>' +
        '  </div>' +
        '</article>';
    }).join('');

    renderHubStories();
  }

  var SERVICE_BAND_PHOTOS = {
    'landscape-design': ['slide10', 'Backyard pool, palms and Camelback views', 'Paradise Valley, AZ'],
    'hardscaping': ['slide2', 'Paver deck, spillway wall and lit planters', 'Scottsdale, AZ'],
    'outdoor-kitchens': ['fireplace', 'Covered patio with fireplace and lounge', 'Scottsdale, AZ'],
    'fire-features': ['slide3', 'Poolside fire pit and lounge seating', 'Scottsdale, AZ'],
    'desert-landscaping': ['slide6', 'Pool, boulders and desert planting below red rock', ''],
    'artificial-turf': ['slide4', 'Turf with stepping pavers beside a pool', ''],
    'outdoor-lighting': ['slide3', 'Pool deck and fire table lit at dusk', ''],
    'pergola-shade': ['slide4', 'Covered patio, pool deck and lounge seating', 'Scottsdale, AZ'],
    'irrigation': ['slide7', 'Planting beds on drip around a turf lawn', 'Phoenix, AZ']
  };

  function buildServicePhotoBandMarkup(service) {
    var photo = SERVICE_BAND_PHOTOS[service.slug];
    if (!photo) return '';
    var base = withBase('img/projects/' + photo[0]);
    return '' +
      '<section class="service-band" id="service-photo-band" aria-label="Example project photo">' +
      '<img src="' + base + '-1280.avif" srcset="' + base + '-768.avif 768w, ' + base + '-640.avif 640w, ' + base + '-1280.avif 1280w" sizes="100vw" alt="' + photo[1] + '" loading="lazy" decoding="async" width="1280" height="675" />' +
      '<p class="service-band__caption"><strong>' + photo[1] + '</strong><span>' + (photo[2] ? photo[2] + ' &middot; ' : '') + 'Example project</span></p>' +
      '</section>';
  }

  function insertServicePhotoBand(service, anchor) {
    // Already in the page HTML (scripts/render-service-pages.js): leave it.
    if (!anchor || document.getElementById('service-photo-band')) return;
    var markup = buildServicePhotoBandMarkup(service);
    if (markup) anchor.insertAdjacentHTML('afterend', markup);
  }

  /* Used by scripts/render-service-pages.js to write the same markup into the HTML. */
  function serviceMarkupFor(slug) {
    var service = window.getServiceBySlug ? window.getServiceBySlug(slug) : null;
    if (!service) return null;
    return {
      proof: buildProofMarkup(),
      whatYouGet: buildWhatYouGetMarkup(service),
      cards: buildServiceCardsMarkup(service),
      band: buildServicePhotoBandMarkup(service),
      gallery: buildServiceGalleryMarkup(service)
    };
  }

  function renderServicePage() {
    if (!root || !root.dataset.serviceSlug) return;

    var service = (window.getServiceBySlug && window.getServiceBySlug(root.dataset.serviceSlug)) || null;
    if (!service) return;

    var heroBackground = document.querySelector('.service-hero__bg');
    var heading = byId('service-heading');
    var subtext = byId('service-subtext');
    var breadcrumbCurrent = byId('service-breadcrumb-current');
    var ctaPrimaryAll = document.querySelectorAll('[data-service-consultation-link]');
    var ctaHeading = document.querySelector('.service-cta .section-title');
    var ctaCopy = document.querySelector('.service-cta__copy p:not(.eyebrow)');
    var proof = byId('service-proof');
    var whatYouGet = byId('service-what-you-get');
    var process = byId('service-process');
    var gallery = byId('service-gallery');
    var area = byId('service-area-text');
    var faq = byId('service-faq');
    var related = byId('related-services-list');
    var relatedSection = related ? related.closest('.service-related') : null;
    var gallerySection = gallery ? gallery.closest('.service-block') : null;
    var faqHeading = faq && faq.closest('.service-block')
      ? faq.closest('.service-block').querySelector('.section-title')
      : null;

    if (heading) heading.textContent = service.heroHeadline;
    if (breadcrumbCurrent) breadcrumbCurrent.textContent = service.title;
    if (subtext) subtext.textContent = service.heroSubtext;
    var heroImage = service.heroImage || (Array.isArray(service.gallery) && service.gallery.length ? service.gallery[0].src : '');
    // services.css already sets each page's hero (AVIF, 640px on phones) and the
    // page preloads that file. Only fall back to the data image when it does not.
    var cssHero = heroBackground && window.getComputedStyle
      ? window.getComputedStyle(heroBackground).backgroundImage
      : '';
    if (heroBackground && heroImage && (!cssHero || cssHero === 'none')) {
      heroBackground.style.backgroundImage = 'url(\"../' + heroImage + '\")';
    }

    var ctaLabel = serviceCtaLabel(service);
    ctaPrimaryAll.forEach(function (link) {
      link.setAttribute('href', serviceConsultationHref(service));
      link.textContent = ctaLabel;
    });

    if (ctaHeading) {
      ctaHeading.textContent = ctaLabel;
    }
    if (ctaCopy) {
      ctaCopy.textContent = 'Share your city, project goals, and target timeline so we can map the right next step for your ' + service.title.toLowerCase() + ' project.';
    }

    // The proof strip, list and cards ship in the page HTML now. Only build them
    // here for a page that does not have them yet.
    if (proof && !proof.hasAttribute('data-prerendered')) {
      proof.innerHTML = buildProofMarkup();
    }

    if (whatYouGet && !document.getElementById('service-typical-range')) {
      whatYouGet.innerHTML = buildWhatYouGetMarkup(service);
      var cardsMarkup = buildServiceCardsMarkup(service);
      if (cardsMarkup) whatYouGet.insertAdjacentHTML('afterend', cardsMarkup);
    }

    if (process) {
      process.innerHTML = service.process.map(function (step, index) {
        var displayIndex = String(index + 1).padStart(2, '0');
        return '' +
          '<article class="service-step">' +
          '  <span class="service-step__num">' + displayIndex + '</span>' +
          '  <p>' + step + '</p>' +
          '</article>';
      }).join('');
    }

    if (gallery && !gallery.hasAttribute('data-prerendered')) {
      gallery.innerHTML = buildServiceGalleryMarkup(service);
    }

    if (gallerySection) {
      var existingStorySection = document.getElementById('service-project-story-section');
      if (existingStorySection) existingStorySection.remove();
      if (service.featuredProject) {
        var storySection = document.createElement('section');
        storySection.className = 'service-block service-block--alt service-story-section';
        storySection.id = 'service-project-story-section';
        storySection.innerHTML = '' +
          '<div class="container">' +
          '  <header class="service-block__header reveal reveal--left">' +
          '    <h2 class="section-title">One Example ' + service.title + ' Project</h2>' +
          '    <p>A quick snapshot of how this service usually gets scoped, timed, and used in Arizona backyards.</p>' +
          '  </header>' +
          '  <div class="service-story-grid service-story-grid--single">' +
               buildServiceStoryMarkup(service) +
          '  </div>' +
          '</div>';
        gallerySection.insertAdjacentElement('afterend', storySection);
      }
    }

    var firstBlock = document.querySelector('main .service-block');
    insertServicePhotoBand(service, firstBlock);

    if (area) {
      area.textContent = service.serviceAreaText;
    }

    if (faq) {
      faq.innerHTML = service.faqs.map(function (item, index) {
        var openClass = index === 0 ? ' is-open' : '';
        var expanded = index === 0 ? 'true' : 'false';
        return '' +
          '<article class="faq-item service-faq__item' + openClass + '">' +
          '  <button class="faq__question service-faq__question" type="button" aria-expanded="' + expanded + '">' +
          '    <span>' + item.q + '</span><span class="faq__icon" aria-hidden="true">+</span>' +
          '  </button>' +
          '  <div class="faq__answer"><p>' + item.a + '</p></div>' +
          '</article>';
      }).join('');
    }

    if (faqHeading) {
      faqHeading.textContent = 'Questions Homeowners Ask About ' + service.title;
    }

    if (related) {
      var currentPath = normalizePath(service.path);
      var relatedServices = services.filter(function (item) {
        return normalizePath(item.path) !== currentPath;
      }).slice(0, 3);

      related.innerHTML = relatedServices.map(function (item) {
        return '<li><a href=\"' + withBase(item.path) + '\">' + item.title + '</a></li>';
      }).join('');
    }


    if (relatedSection) {
      var existingResourceBlock = relatedSection.querySelector('.service-related__resources');
      if (existingResourceBlock) existingResourceBlock.remove();
      if (Array.isArray(service.resources) && service.resources.length) {
        var resourceBlock = document.createElement('div');
        var relatedContainer = relatedSection.querySelector('.container');
        if (!relatedContainer) return;
        resourceBlock.className = 'service-related__resources reveal';
        resourceBlock.innerHTML =
          '<h3 class="service-related__eyebrow">Related guides</h3>' +
          '<ul class="service-related__resource-list">' +
          service.resources.map(function (item) {
            return '<li><a href="' + normalizeDisplayPath(item.path) + '">' + item.title + '</a></li>';
          }).join('') +
          '</ul>';
        relatedContainer.appendChild(resourceBlock);
      }
    }

    injectFaqSchema(service);
  }

  if (typeof window.__collectServiceMarkup === 'function') {
    window.__collectServiceMarkup(serviceMarkupFor);
    return;
  }

  renderHub();
  renderServicePage();
})();
