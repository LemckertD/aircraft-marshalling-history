# Centrale VDGS-database

Wijzig uitsluitend [vdgs-systems.json](vdgs-systems.json) voor gedeelde koppelingen. Verhoog bij iedere wijziging `version` met 1 en pas `updatedAt` (JJJJ-MM-DD) aan. Voeg de VOP toe aan `systems` of wijzig de bestaande code. Gebruik `unknown` om een koppeling als onbekend te markeren.

Codes: `t23` ADB Safedock T2-23; `t24` ADB Safedock T2-24; `hw` Honeywell PA3+; `agnis` AGNIS-PAPA; `none` Geen VDGS; `unknown` Onbekend.

Beide apps lezen deze openbare lijst bij opening, opnieuw bij verbinding/terugkeer en iedere vijf minuten zolang de app zichtbaar is. Bij Beheer is een handmatige synchronisatieknop. GitHub-caching kan vertraging geven. Bij offline gebruik blijft de laatst geldige lijst beschikbaar, anders de ingebouwde basis. Lokale aanvullingen bestaan alleen op het eigen apparaat; centrale expliciete koppelingen hebben voorrang. Vastgelegde dockingbeoordelingen wijzigen niet door synchronisatie. Voeg geen persoonsgegevens, wachtwoorden of interne documenten toe. Controleer VOP-koppelingen voordat ze gebruikt worden; dit is geen operationele bron.

## Bufferposities

Voor een bufferpositie zonder VDGS: voeg de VOP toe aan `systems` met code `none` én aan de optionele lijst `bufferPositions` (niet aan `parkingModes`). Logbook toont dan **Bufferpositie (geen VDGS)**. Oude Assessor-versies blijven compatibel en lezen deze als `none`; de aparte categoriebenaming is alleen beschikbaar in Logbook. Houd `version` en `updatedAt` bij iedere wijziging bij.
