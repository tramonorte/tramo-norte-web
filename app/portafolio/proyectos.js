// Proyectos con página propia en /portafolio/<slug>. Imágenes en public/img/proyectos/<slug>/NN.webp
// Cada imagen: [archivo, ancho, alto, tipo] donde tipo 'p' = plano o diagrama (fondo blanco, sin recorte).
export const PROYECTOS = [
  {
    slug: 'cocina-publica',
    nombre: 'Cocina Pública',
    lugar: 'Población Arturo Prat, Calama',
    portada: '03',
    texto: [
      'El proyecto tiene como sentido ser el centro articulador de las necesidades de los programas y usuarios de su contexto próximo. La propuesta, en la población Arturo Prat de la ciudad de Calama, responde a un marco donde se realizan actividades sociales, tanto de autogestión de los vecinos como de la municipalidad, con entregas de insumos básicos.',
      'Con estos antecedentes se le da propósito de lugar convocante a un territorio eriazo, en un barrio con problemáticas de sustentabilidad de recursos. La cocina pública funciona como una centralidad en respuesta a estas necesidades, proyectando desde ella el uso del material y su funcionamiento.',
    ],
    imagenes: [
      ['01', 1136, 1384], ['02', 1180, 1804], ['04', 1800, 605], ['05', 1800, 626], ['07', 1800, 935, 'p'],
      ['06', 1342, 1754, 'p'], ['13', 1304, 1800, 'p'], ['08', 1800, 630, 'p'], ['09', 1800, 654, 'p'],
      ['10', 1800, 572, 'p'], ['11', 1800, 653, 'p'], ['12', 1800, 579, 'p'],
    ],
  },
  {
    slug: 'ctac',
    nombre: 'Centro de Talleres de Agricultores',
    sigla: 'CTAC',
    lugar: 'Borde del Río Loa, Calama',
    portada: '01',
    texto: [
      'El proyecto se emplaza en el borde del Río Loa, en la ciudad de Calama, reconociéndolo como un elemento esencial para el desarrollo del programa de agricultura. El gesto transversal y de mayor pregnancia hacia el río se caracteriza por un desarrollo progresivo.',
      'Primero, la extracción de recursos de agua y su sanitización; luego, el espacio de agricultura mediante invernaderos y talleres; y finalmente, el pensar del futuro como respuesta a una agricultura urbana colectiva.',
    ],
    imagenes: [
      ['02', 1778, 1982], ['05', 1800, 950], ['04', 1800, 796], ['03', 1800, 865], ['06', 1800, 618],
      ['08', 1800, 1194, 'p'], ['09', 1800, 1052, 'p'], ['10', 1800, 793, 'p'], ['07', 1800, 1764, 'p'], ['11', 1800, 1237, 'p'],
    ],
  },
  {
    slug: 'conservatorio',
    nombre: 'Conservatorio de Música y Arte',
    sigla: 'CONMUART',
    lugar: 'Paseo de los Artistas, casco histórico',
    portada: '01',
    texto: [
      'La intervención propone la rehabilitación de tres manzanas del casco histórico de la ciudad con el proyecto “Paseo de los Artistas”, nombre que surge de la propuesta urbana del conservatorio de artes y música para la zona norte del país. Ubicado en la manzana 3, pretende rescatar el programa del teatro de la ciudad y reformular los programas que conviven con el edificio.',
      'La propuesta dialoga con la geomorfología a través de su escalaridad: busca enlazar los edificios patrimoniales hoy dispersos reconociendo los vacíos que guían un recorrido en la vertical, que remata en la contención generada por los volúmenes del conservatorio. El recorrido genera plataformas para la permanencia y circuitos perimetrales con conexiones visuales.',
    ],
    imagenes: [
      ['02', 1721, 914], ['03', 1490, 1055], ['05', 1800, 1095, 'p'], ['06', 1800, 1117, 'p'],
    ],
  },
  {
    slug: 'empart-5',
    nombre: 'Conjunto Habitacional EMPART 5',
    lugar: 'Arica, Chile',
    portada: '04',
    texto: [
      'El proyecto propone un conjunto de viviendas colectivas que se organiza a partir de un sistema de patios y recorridos, generando calidad espacial, confort ambiental y cohesión comunitaria.',
      'La forma se adapta al contexto y clima de Arica, privilegiando la ventilación cruzada, la sombra y la relación con el espacio público. La envolvente dialoga con el lenguaje del edificio EMPART 5, donde los quiebrasoles se reinterpretan como cintas macizas de hormigón.',
    ],
    imagenes: [
      ['01', 876, 886], ['02', 867, 886], ['03', 1800, 1539], ['06', 1727, 910], ['05', 1800, 1157, 'p'],
      ['07', 1800, 1740, 'p'], ['08', 1800, 1776, 'p'], ['09', 754, 1956, 'p'],
    ],
  },
  {
    slug: 'observatorio',
    nombre: 'Observatorio Fisiográfico Lomas Rocosas',
    lugar: 'Pan de Azúcar',
    portada: '01',
    texto: [
      'El proyecto nace desde el reconocimiento del lugar patrimonial “Salitrera Chacabuco”, precisamente en la zona industrial, y se orienta según el recorrido de los carriles de madera por donde se transportaban los vagones con salitre.',
      'La propuesta, en su gesto y programa de pabellón expositivo, tiene el rol de valorizar y resaltar las preexistencias y narrar la historia a través de su recorrido.',
    ],
    imagenes: [
      ['02', 1800, 986], ['03', 988, 622], ['04', 1800, 928], ['05', 1800, 1278], ['06', 1800, 1399],
      ['07', 1800, 1701], ['08', 1800, 754, 'p'], ['09', 1800, 799, 'p'], ['10', 1800, 697, 'p'],
    ],
  },
  {
    slug: 'simulacion-minera',
    nombre: 'Simulación de Seguridad en Perforación',
    sigla: 'ANIMACIÓN INDUSTRIAL 3D',
    video: 'video', // video.mp4 + video.webp (portada del video)
    lugar: 'Gran minería, norte de Chile',
    portada: '01',
    texto: [
      'Video de simulación desarrollado para una gran minera a partir de un incidente ocurrido en faena. El objetivo fue reconstruir el evento paso a paso y convertirlo en una herramienta clara de capacitación para los equipos de operación y mantenimiento.',
      'Modelamos en Blender una perforadora y una cama Safe Load con sus componentes reales: mástil, barras de perforación, plataforma, barandas y elementos de sujeción. Cada pieza se trabajó a escala para que la animación mostrara con precisión las posiciones, distancias y movimientos involucrados.',
      'La animación detalla el protocolo de seguridad completo, desde la primera alerta hasta el aislamiento del área, e identifica las piezas que intervienen en cada etapa. El resultado es un video fotorrealista con subtítulos que permite revisar el procedimiento sin exponer a nadie al riesgo.',
    ],
    antesVideo: [['03', 1972, 1186, 'p']], // vista de Blender, se muestra antes del video
    imagenes: [
      ['02', 1376, 752],
    ],
  },
]
