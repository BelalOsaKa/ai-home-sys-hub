// The team's first 6 research papers (from the "research papers" folder), with summaries written by Claude.
module.exports = [
  {
    title: 'Routine-Deviation Detection in Smart-Home Sensor Networks Using GRU Prediction',
    url: 'https://doi.org/10.3390/s26144463',
    body: 'Aman, Kumari, Zafar & Rybarczyk — Sensors 2026, 26, 4463 (Dalarna University). Folder: research papers / Anomaly Detection in Smart Homes for Older Adults Using Autoencoders and LSTM.',
    tags: ['anomaly detection', 'gru', 'routine', 'home sensors', 'explainable ai'],
    disabilities: ['elderly', 'cognitive'],
    status: 'key',
    summary: `**TL;DR** Learns each resident's normal daily routine from cheap motion and door sensors with a GRU, then flags days that deviate and shows them on 24-hour radar charts so a human can see *when* and *where* the routine changed.

**Method**
- Stage 1: sensor events aligned on a 2-second calendar, counted per hour, grouped into household zones (bedroom, kitchen, entrance…), turned into daily routine profiles
- GRU predicts the next day's zone activity from a 3-day lookback; days with high prediction error become candidate deviations (participant-specific adaptive threshold)
- Stage 2: radar plots of the recent period against the learned routine for expert review
- Baselines: Previous-Day and Seasonal Naïve

**Data**
- 28 days of unlabeled data from 4 independently living older adults (motion + door-contact sensors only, no cameras)

**Results**
- GRU RMSE 0.136–0.180 and MAE 0.126–0.138 across participants
- Beat the Previous-Day baseline for all 4 and Seasonal Naïve for 3 of 4
- Single-zone inputs beat multi-zone combinations (more zones = more behavioral noise)

**Use in our project**
- Blueprint for our "something is wrong today" module: no labels needed, privacy-preserving, cheap sensors
- Personal baselines per resident instead of one global threshold, which matters for users with very different disabilities
- Radar view is a good idea for the caregiver dashboard
- Pairs well with camera fall detection: sensors catch slow changes, cameras catch sudden events

**Limitations**
- Only 4 participants and 28 days; proof of concept
- No clinically labeled anomalies, so "deviation" is not confirmed as a real health problem`,
  },
  {
    title: 'Vision-Based Fall Detection with Convolutional Neural Networks',
    url: 'https://doi.org/10.1155/2017/9474806',
    body: 'Núñez-Marcos, Azkune & Arganda-Carreras — Wireless Communications and Mobile Computing, 2017. Folder: research papers / fall detection cnn.',
    tags: ['fall detection', 'cnn', 'optical flow', 'transfer learning', 'vgg16'],
    disabilities: ['elderly', 'mobility'],
    status: 'key',
    summary: `**TL;DR** Detects falls from video by turning frames into optical-flow images (motion only, not appearance) and classifying stacks of them with a VGG-16 CNN. It reached state-of-the-art results on three public fall datasets.

**Method**
- Optical flow computed between consecutive frames and stacked, so the network sees motion and ignores room appearance and lighting
- VGG-16 with a 3-step transfer-learning scheme: ImageNet, then action recognition (UCF101), then fall detection
- Fully connected classifier for fall vs. no fall, with class weighting for the rare fall class

**Data**
- URFD, Multicam (8 cameras), FDD — all public

**Results**
- URFD: sensitivity 100%, specificity 94.86%
- Multicam: sensitivity 98.07%, specificity 96.20%
- FDD: sensitivity 93.47%, specificity 97.23%
- Also tested with darkened images and dynamic lighting

**Use in our project**
- Strong, well-cited baseline for our fall detection model; datasets are public, so we can reproduce it
- Optical flow makes the model less dependent on what the room looks like, which helps when we move from datasets to a real (or simulated) house
- Can be compared directly with the YOLO + CNN-LSTM pose approach (see the IJNRD 2025 paper)

**Limitations**
- Optical flow is heavy to compute; real-time on a Raspberry Pi is not shown
- Needs a separate classifier fitted per dataset`,
  },
  {
    title: 'Vision-Based Deep Learning Fall Detection System for Elderly People',
    url: null,
    body: 'Harisha S B et al. — IJNRD Vol. 10, Issue 12, Dec 2025 (JNN College of Engineering, Shivamogga). Folder: research papers / fall detection cnn.',
    tags: ['fall detection', 'yolo', 'cnn-lstm', 'pose estimation', 'raspberry pi', 'gsm alert'],
    disabilities: ['elderly', 'mobility'],
    status: 'read',
    summary: `**TL;DR** A complete low-cost fall detector: webcam + Raspberry Pi 5 runs YOLO to find the person, extracts body keypoints, and a CNN-LSTM decides if the posture sequence is a fall. Then it sounds a buzzer and sends an SMS through a GSM module.

**Method**
- YOLOv3 person detection, then body keypoints (head, shoulders, hips, knees, ankles…)
- Posture features: body tilt, joint angles, vertical displacement
- CNN for spatial posture features, LSTM over the frame sequence; fall when probability is above a threshold
- Alerts: buzzer on the Pi and SMS to the caregiver via GSM; RealVNC for remote monitoring

**Data**
- Annotated fall and non-fall video sequences (specific dataset and numbers not stated in detail)

**Results**
- Reports "high accuracy, sensitivity and specificity" in real time; exact numbers not clearly stated

**Use in our project**
- Closest to a hardware demo we could actually build: camera, Pi, alert path to a caregiver
- Keypoint-based input is lighter than optical flow and more private (we can store skeletons instead of video)
- The alert chain (local buzzer plus remote message) maps directly to our caregiver notification feature

**Limitations**
- Weak evaluation reporting; treat the results as unverified
- A single camera needs a full-body view; occlusion is not handled`,
  },
  {
    title: 'Can neural networks model the human perception of geometric shapes?',
    url: 'https://doi.org/10.1371/journal.pcbi.1014554',
    body: 'Pajot, Morfoisse, Sablé-Meyer, Lakretz & Dehaene — PLOS Computational Biology, July 2026. Kept as general background on CNN / Vision Transformer representations (not fall-detection specific).',
    tags: ['cnn', 'vision transformer', 'background', 'representations'],
    disabilities: [],
    status: 'read',
    summary: `**TL;DR** Compares modern CNNs and Vision Transformers with humans on three geometric-shape perception tasks. Recent networks match human representations on two tasks but still fall short on geometric drawings. Training-data scale matters more than architecture or model size.

**Method**
- Human behavior vs. network representations (CNNs, ViTs, CLIP, DINOv3…) of different sizes and training sets
- Representation similarity analysis (dissimilarity matrices) on quadrilateral, geometric-shape and drawing tasks

**Data**
- Human experiments from Sablé-Meyer et al. plus pretrained vision models; code at github.com/MaxencePajot/geometry_in_neural_networks

**Results**
- Large-data models predict human performance better than a symbolic model on 2 of 3 tasks
- The main driver of human-likeness is training-data size, not architecture or parameter count

**Use in our project**
- Background for the "why pretrained models" argument in our report: models trained on huge datasets transfer better, which supports fine-tuning pretrained backbones for fall or gesture recognition
- Not directly about smart homes; cite only in the literature/background chapter

**Limitations**
- Cognitive-science study; no assistive or smart-home application`,
  },
  {
    title: 'Evolution of AI in Smart Home Systems: A Comprehensive Review',
    url: 'https://doi.org/10.46860/cgcijctr.2024.06.10.388',
    body: 'Kaur et al. — CGC International Journal of Contemporary Technology and Research, Vol. 6 Issue 2, 2024. Folder: research papers / smart home.',
    tags: ['smart home', 'review', 'iot', 'voice assistants', 'privacy'],
    disabilities: ['all'],
    status: 'read',
    summary: `**TL;DR** A broad review of how AI entered smart homes, from early automation to today's connected, learning systems. It covers the main application areas, trends, and the privacy, security and ethics problems that come with them.

**Method**
- Literature review; no experiments

**Data**
- Not applicable

**Results**
- Application areas: home automation, energy management, security and surveillance, healthcare monitoring, personalized assistance
- Trends: voice assistants (Alexa, Google Assistant, Siri) and local-language voice support, smart locks, IoT interoperability, cloud AI
- Challenges: privacy, data security, ethics, regulation

**Use in our project**
- Good source for the introduction and background chapter (history and application areas)
- Its point about local-language voice assistants supports our plan for Arabic (Egyptian) voice control
- The privacy and security section supports the design choices we'll need to justify (local processing, storing skeletons instead of video)

**Limitations**
- General review, not focused on disability; few technical details or numbers`,
  },
  {
    title: 'Internet of Things in Assistive Technology for People with Visual Impairment: A Scoping Review',
    url: 'https://doi.org/10.4103/IJO.IJO_1486_25',
    body: 'Chauhan, Senjam, Rana, Singh & Singh — Indian Journal of Ophthalmology (AIIMS / ICMR). Folder: research papers / smart home.',
    tags: ['iot', 'assistive technology', 'visual impairment', 'review', 'raspberry pi', 'arduino'],
    disabilities: ['visual'],
    status: 'read',
    summary: `**TL;DR** PRISMA scoping review of IoT assistive devices for blind and low-vision people (2020 – Mar 2025). Most are smart canes, built on Raspberry Pi or Arduino, with accuracy from 87.8% (navigation) to 93% (voice control) and 100% (object identification).

**Method**
- PRISMA scoping review: 705 articles screened, 18 full-text studies included

**Data**
- 18 studies; devices use ultrasonic sensors, GPS, cameras, Raspberry Pi / Arduino, AI object detection

**Results**
- 38% of studies are smart canes/sticks; 16% each navigation devices and smart glasses
- Accuracy: 87.8% navigation, 93% voice control, 100% object identification
- Gaps: usability testing with real users, hardware limits, small datasets, adapting to different environments, cost

**Use in our project**
- Evidence for the visual-impairment part: voice control as the main way to operate the home, plus spoken feedback
- Raspberry Pi and Arduino are the standard low-cost platforms, which supports our hardware choice if we build a prototype
- Their gaps (usability testing, user-centered design) are things we can address and claim as contributions

**Limitations**
- Only 18 studies, mostly small prototypes; focused on mobility aids more than home control`,
  },
];
