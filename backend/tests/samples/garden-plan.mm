<map version="freeplane 1.9.13">
<!--To view this file, download free mind mapping software Freeplane from https://www.freeplane.org -->
<node TEXT="Garden plan" FOLDED="false" ID="ID_root">
<richcontent TYPE="NOTE" CONTENT-TYPE="xml/">
<html>
  <head></head>
  <body>
    <p>Spring <b>2027</b></p>
    <p>Start early</p>
  </body>
</html>
</richcontent>
<node TEXT="Beds" POSITION="right" ID="ID_beds" FOLDED="true">
<icon BUILTIN="full-1"/>
<icon BUILTIN="button_ok"/>
<icon BUILTIN="pencil"/>
<attribute NAME="Size" VALUE="3 m"/>
<arrowlink DESTINATION="ID_water" MIDDLE_LABEL="needs"/>
<node TEXT="Tomatoes" ID="ID_tom" LINK="https://example.com/tomatoes"/>
<node ID="ID_herbs">
<richcontent TYPE="NODE">
<html><body><p>Herbs &amp; <i>flowers</i></p></body></html>
</richcontent>
<richcontent TYPE="DETAILS">
<html><body><p>Basil, mint</p></body></html>
</richcontent>
</node>
</node>
<node TEXT="Watering" POSITION="left" ID="ID_water" LINK="#ID_tom">
<icon BUILTIN="50%"/>
<node TEXT="Hose" ID="ID_hose" LINK="file:/home/me/hose.pdf"/>
<arrowlink DESTINATION="ID_missing"/>
</node>
</node>
</map>
