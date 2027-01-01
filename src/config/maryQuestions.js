// src/config/maryQuestions.js
// Mary's questions, copied word for word from Handover 3 and her 9 Science questions of 1 January 2027. This file only holds the list.
// loadQuestions.js reads it and does the saving.
//
// Each line is: [code, department, course group, question text]
// Junior questions have null for the group, because juniors are matched to a department only.
//
// TO ADD MORE QUESTIONS LATER: paste them at the end of their department's list with the next code,
// then run loadQuestions.js again. It adds the new ones only.
// Never reuse or change a code. The code is how the script knows a question is already saved.

export const QUESTIONS = [
  // JUNIORS: 21 questions, 7 for each department
  ["JSS-01", "Science", null, "I like to open or fix my toys, my radio or my torch to see what is inside and why it is not working."],
  ["JSS-02", "Arts", null, "I enjoy writing stories, poems or songs, or drawing, even when nobody asked me to."],
  ["JSS-03", "Commercial", null, "I have sold something before, like sweets, snacks or my old things, or I have thought about how to start selling something."],
  ["JSS-04", "Science", null, "I wonder how a television shows people, how a radio or loudspeaker plays voices and music, and how a phone lets me see someone far away, when nobody is inside them."],
  ["JSS-05", "Arts", null, "I like acting, singing, dancing or reciting in front of people, for example at school, in church or at an event."],
  ["JSS-06", "Commercial", null, "I notice which shop or seller in the market gets many customers, and I wonder why."],
  ["JSS-07", "Science", null, "I wonder how a car, a motorcycle or an aeroplane is able to move or fly."],
  ["JSS-08", "Arts", null, "I enjoy debating and giving reasons for what I believe, in class or at home, even in front of my teachers and parents."],
  ["JSS-09", "Commercial", null, "I enjoy bargaining, and I feel good when I get a lower price."],
  ["JSS-10", "Science", null, "I want to know how a small seed grows into a plant, or how long animals like chickens and goats can live."],
  ["JSS-11", "Arts", null, "I like to know why people think or believe differently from me, and I listen to their reasons."],
  ["JSS-12", "Commercial", null, "I save money for things I want, and I keep track of how much I received and how much I spent."],
  ["JSS-13", "Science", null, "I am curious about my own body, like how I can run fast or jump high, why my hair grows, or why I fall sick sometimes."],
  ["JSS-14", "Arts", null, "I like to know how Nigeria became the country it is today, and what happened long ago."],
  ["JSS-15", "Commercial", null, "I like being the one who collects the money and writes it down when my class or my friends must contribute."],
  ["JSS-16", "Science", null, "I wonder how the sun can give us light and power for our bulbs through solar panels."],
  ["JSS-17", "Arts", null, "I speak up when I see someone being treated unfairly, for example when a student is being bullied."],
  ["JSS-18", "Commercial", null, "I wonder why the price of things like rice, garri or fuel keeps changing."],
  ["JSS-19", "Science", null, "I enjoy riddles and number puzzles, and I keep trying until I find the answer."],
  ["JSS-20", "Arts", null, "I like telling my friends about something that happened in an exciting way that makes them laugh or listen well, like a radio or television presenter."],
  ["JSS-21", "Commercial", null, "I like organising people, such as sharing roles for a class project or an event, so that it goes well."],

  // SENIORS, SCIENCE: 24 questions, 3 for each group
  ["SSS-SCI-01", "Science", "Medicine and health care", "I like helping people at home or around me who are sick, for example by bringing them water or food, or reminding them to take their drugs."],
  ["SSS-SCI-02", "Science", "Medicine and health care", "I stay calm when someone near me is injured or unwell, and I look for what to do instead of panicking or running away."],
  ["SSS-SCI-03", "Science", "Body and life sciences", "I want to know why a friend or someone in my family fell sick, how germs pass from one person to another, and what could have stopped it."],
  ["SSS-SCI-04", "Science", "Body and life sciences", "I wonder how my body works, like how my hair grows, how I can run faster or jump higher, or how I can write faster with my hand."],
  ["SSS-SCI-05", "Science", "Engineering and machines", "I enjoy trying to fix my toys or my belongings with my hands when they spoil, before I ask anyone for help."],
  ["SSS-SCI-06", "Science", "Engineering and machines", "I enjoy finding out how machines around me work, like how my parents' car moves, how a generator makes power, or how a television shows people when nobody is inside it."],
  ["SSS-SCI-07", "Science", "Engineering and machines", "I often think of ways to make things I use every day work better, like my phone, my school bag, my chair, my door or the bus I enter."],
  ["SSS-SCI-08", "Science", "Computing, maths and numbers", "I wonder how a phone can show me someone who is far away, or how a game or an app knows what I pressed, and I would like to learn how to make one."],
  ["SSS-SCI-09", "Science", "Computing, maths and numbers", "I enjoy number puzzles and riddles that take a long time to solve, and I keep trying until I get the answer."],
  ["SSS-SCI-10", "Science", "Physical sciences and earth", "I am curious about how the earth works, like what is under the ground, why it rains, and how the sun and the moon stay where they are."],
  ["SSS-SCI-11", "Science", "Physical sciences and earth", "I enjoy learning how a solar panel takes power from the sun to light a bulb or charge a phone, and how light and electricity reach our homes."],
  ["SSS-SCI-12", "Science", "Farming, food and animals", "I am fascinated by how a small seed grows into a big plant or a vegetable we can eat, and I want to know what makes it grow well."],
  ["SSS-SCI-13", "Science", "Farming, food and animals", "I wonder how animals live and grow, like how a small chick becomes a big hen, or how long a chicken or a goat can live."],
  ["SSS-SCI-14", "Science", "Buildings, land and planning", "I wonder how buildings, roads and bridges were planned and built so that they do not fall."],
  ["SSS-SCI-15", "Science", "Teaching sciences", "I enjoy explaining how something works to a friend until they understand it, and I feel happy when I see that they finally get it."],
  ["SSS-SCI-16", "Science", "Medicine and health care", "When I am in a hospital, clinic or chemist, I like to watch what the health workers do, and I wonder how they find out what is wrong with a person."],
  ["SSS-SCI-17", "Science", "Body and life sciences", "I wonder why children often look like their parents, and why two children from the same parents can still look different."],
  ["SSS-SCI-18", "Science", "Computing, maths and numbers", "I like using numbers to find things out, like which footballer scores most often, or which days of the week we get light the most."],
  ["SSS-SCI-19", "Science", "Physical sciences and earth", "I wonder why things change when they are mixed, heated or left outside, like why soap removes oil, why iron rusts, or why palm oil becomes thick when it is cold."],
  ["SSS-SCI-20", "Science", "Farming, food and animals", "I want to know why food spoils, and how people make it last longer, like by drying fish or turning cassava into garri."],
  ["SSS-SCI-21", "Science", "Buildings, land and planning", "When I see an empty piece of land, I imagine what could be built on it and where each part would go, like the rooms, the windows and the gate."],
  ["SSS-SCI-22", "Science", "Buildings, land and planning", "I notice when an area is badly arranged, like when roads flood, gutters block or houses are too close together, and I think about how it could be planned better."],
  ["SSS-SCI-23", "Science", "Teaching sciences", "When a friend does not understand something in Maths or a science subject, I look for another way to show it, like a drawing or things around us."],
  ["SSS-SCI-24", "Science", "Teaching sciences", "I enjoy helping younger children with their school work, and I stay patient even when they get it wrong many times."],

  // SENIORS, COMMERCIAL: 15 questions
  ["SSS-COM-01", "Commercial", "Money, banking and accounts", "I like to discuss how money works, like how people become rich, why some businesses grow while others fail, or why money loses value."],
  ["SSS-COM-02", "Commercial", "Money, banking and accounts", "I keep track of my pocket money and gifts: I know how much I received, how much I spent and how much is left."],
  ["SSS-COM-03", "Commercial", "Money, banking and accounts", "I have saved money for something I wanted, alone or in a contribution group like ajo or esusu, and I like watching the money grow."],
  ["SSS-COM-04", "Commercial", "Money, banking and accounts", "I wonder how a bank or a POS agent can send money from one person to another through a phone, without anyone carrying cash."],
  ["SSS-COM-05", "Commercial", "Money, banking and accounts", "I like being the one who collects the money and writes it down when my class, my family or my friends must contribute for something."],
  ["SSS-COM-06", "Commercial", "Business and marketing", "I have sold something before, like snacks, sweets, recharge cards or my old things, or I have seriously thought about how to start selling something."],
  ["SSS-COM-07", "Commercial", "Business and marketing", "I notice why one shop or seller in the market gets many customers while the one beside them gets few, and I think about what the second seller should change."],
  ["SSS-COM-08", "Commercial", "Business and marketing", "I enjoy bargaining in the market, and I feel good when I get a lower price or sell at a better price."],
  ["SSS-COM-09", "Commercial", "Business and marketing", "I enjoy making people want something: I like to describe it, give it a catchy name or make an advert for it, like the ones I hear on radio or see on television."],
  ["SSS-COM-10", "Commercial", "Business and marketing", "I think about how I could provide something that people struggle to find or pay too much for, and earn money from it."],
  ["SSS-COM-11", "Commercial", "Economics and public affairs", "I wonder why the price of things like rice, garri or fuel keeps changing, and who decides how much we pay."],
  ["SSS-COM-12", "Commercial", "Economics and public affairs", "I like to follow news or conversations about how money affects ordinary people in Nigeria, like jobs, the exchange rate and the cost of living."],
  ["SSS-COM-13", "Commercial", "Economics and public affairs", "I like to think about how the money a state or a country collects can be used to build roads, schools and hospitals."],
  ["SSS-COM-14", "Commercial", "Economics and public affairs", "I wonder why some countries became rich while others are still struggling, and what could change that."],
  ["SSS-COM-15", "Commercial", "Economics and public affairs", "I enjoy planning how to run something so that everything goes smoothly, like a class project, an event or a small shop."],

  // SENIORS, ARTS: 15 questions
  ["SSS-ART-01", "Arts", "Languages and writing", "I like translating what someone says from one language to another, for example explaining in Yoruba, Igbo or Hausa what was said in another language."],
  ["SSS-ART-02", "Arts", "Languages and writing", "I write stories, poems, songs or long messages for fun, even when nobody asked me to."],
  ["SSS-ART-03", "Arts", "Languages and writing", "I notice when someone uses a word in a funny, clever or wrong way, and I like to know where words come from."],
  ["SSS-ART-04", "Arts", "Languages and writing", "I like reading story books or newspaper articles and noticing how the writer chose the words to make me feel something."],
  ["SSS-ART-05", "Arts", "Media and performing arts", "I enjoy performing in front of people, like acting in a play, singing in church or at an event, dancing or reciting a poem."],
  ["SSS-ART-06", "Arts", "Media and performing arts", "I like making videos, taking photos, designing posters or editing pictures and music to share with others."],
  ["SSS-ART-07", "Arts", "Media and performing arts", "I like telling my friends about something that happened in an exciting way, like a radio or television presenter."],
  ["SSS-ART-08", "Arts", "Media and performing arts", "I wonder how a radio or television programme is planned, like who writes it, who acts or speaks in it and who decides what we see and hear."],
  ["SSS-ART-09", "Arts", "Law, government and society", "I enjoy debating and giving reasons for what I believe, and I do not mind speaking in front of my teachers and parents."],
  ["SSS-ART-10", "Arts", "Law, government and society", "I read the rules carefully before I click accept on a website or an app, or sign an agreement, so that I will not be tricked."],
  ["SSS-ART-11", "Arts", "Law, government and society", "I am interested in how leaders in Nigeria rule, and how their decisions, such as new rules or taxes, affect people's everyday lives."],
  ["SSS-ART-12", "Arts", "Law, government and society", "I speak up when I see someone being treated unfairly, for example when a bigger student bullies a smaller one."],
  ["SSS-ART-13", "Arts", "History, ideas and information", "I enjoy learning how Nigeria came to be, like how the country was formed, who our past leaders were and what happened over the years to make Nigeria what it is today."],
  ["SSS-ART-14", "Arts", "History, ideas and information", "I like asking questions to understand how other people see things, for example why people follow different religions, traditions or ideas."],
  ["SSS-ART-15", "Arts", "History, ideas and information", "I like staying organised, with my notes, files or class records neat and clearly labelled, so that anyone who comes after me can easily find what they need."],
]; // end of the list
