/* Built-in question sets. Format per question: text, options A)-D), then "Answer: X". Blank line between questions.
   Review these against your own course content before using them for marks. */
(function(){
const mk=a=>a.map(([q,o,k])=>q+'\n'+o.map((t,i)=>'ABCD'[i]+') '+t).join('\n')+'\nAnswer: '+'ABCD'[k]).join('\n\n');
const SAMPLE=mk([
['Which pollutant is the main driver of Punjab’s winter smog health warnings?',['Helium','PM2.5','Argon','Neon'],1],
['Which river flows past Lahore?',['Indus','Jhelum','Ravi','Chenab'],2],
['BOD stands for:',['Biological Oxygen Demand','Basic Organic Decay','Bacterial Output Density','Biochemical Oxygen Deficit'],0],
['Which device removes dust from flue gas using an electric field?',['Wet scrubber','Electrostatic precipitator','Biofilter','Cyclone'],1],
['Pakistan’s climate pledges under the Paris Agreement are called:',['NAP','SDG','NDC','EIA'],2]]);
const PRESETS={
'Pollution Control Technologies':mk([
['Which process uses air and microorganisms to remove dissolved organic matter from wastewater?',['Activated sludge process','Screening','Coagulation','Sedimentation'],0],
['Selective catalytic reduction (SCR) mainly controls which pollutant?',['SOx','NOx','Particulate matter','Ozone'],1],
['Which wastewater unit removes grit and heavy inorganic particles?',['Aeration tank','Secondary clarifier','Grit chamber','Digester'],2],
['Which air-pollution device captures particles using a charged electric field?',['Cyclone','Electrostatic precipitator','Packed tower','Biofilter'],1]]),
'Climate Change':mk([
['Which gas contributes most to human-caused warming?',['Carbon dioxide','Nitrogen','Argon','Oxygen'],0],
['Global warming potential (GWP) is expressed relative to:',['Methane','Nitrous oxide','Carbon dioxide','Water vapour'],2],
['The Paris Agreement aims to hold warming well below:',['1°C','2°C','3°C','4°C'],1],
['Pakistan communicates its national climate targets through its:',['NDC','PSDP','IEE','EIA'],0]]),
'Environmental Microbiology':mk([
['Which organism is the standard indicator of faecal contamination in water?',['Escherichia coli','Bacillus subtilis','Nitrosomonas','Rhizobium'],0],
['Nitrification converts ammonia mainly into:',['Nitrogen gas','Nitrate','Methane','Sulphate'],1],
['Organisms that use organic compounds as their carbon source are:',['Autotrophs','Heterotrophs','Phototrophs','Chemolithotrophs'],1],
['Which process occurs without oxygen and produces biogas?',['Anaerobic digestion','Nitrification','Aerobic composting','Photosynthesis'],0]]),
'Global Environmental Politics':mk([
['Which 1987 treaty phases out ozone-depleting substances?',['Kyoto Protocol','Montreal Protocol','Basel Convention','Ramsar Convention'],1],
['The Basel Convention regulates:',['Wetlands','Whaling','Hazardous waste movements','Desertification'],2],
['The Ramsar Convention protects:',['Forests','Wetlands','Coral reefs','Glaciers'],1],
['COP in climate talks stands for:',['Council of Pollution','Conference of the Parties','Convention on Production','Committee of Policy'],1]])
};
window.BJ={SAMPLE,PRESETS};
})();
