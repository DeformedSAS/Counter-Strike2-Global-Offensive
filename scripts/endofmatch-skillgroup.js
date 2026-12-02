'use strict';

var EOM_Skillgroup = (function () {

    var _m_pauseBeforeEnd = 1.5;
    var _m_cP = $.GetContextPanel();

    const DEBUG_SKILLGROUP = false; // standard skillgroup debug
    const DEBUG_PREMIER = false;    // premier debug
    const DEBUG_RANKDOWN = false;   // rankdown debug (works for both standard skillgroup and premier)

    _m_cP.Data().m_retries = 0;

    function _GetSkillgroupEntry(rawData) {
        if (!rawData || typeof rawData !== 'object')
            return null;

        if (typeof MockAdapter !== 'undefined' && typeof MockAdapter.GetLocalPlayerXuid === 'function') {
            var xuid = MockAdapter.GetLocalPlayerXuid();
            if (xuid && rawData[xuid] && typeof rawData[xuid] === 'object') {
                return rawData[xuid];
            }
        }

        if ('new_rank' in rawData || 'old_rank' in rawData || 'num_wins' in rawData) {
            return rawData;
        }

        return null;
    }

    function _ResetVisualState() {
        _m_pauseBeforeEnd = 1.5;
        _m_cP.RemoveClass('eom-skillgroup-show');

        var elEmblem = _m_cP.FindChildInLayoutFile('id-eom-skillgroup-emblem');
        if (elEmblem) {
            elEmblem.RemoveClass('uprank-anim');
        }

        var elNewImage = _m_cP.FindChildInLayoutFile('id-eom-skillgroup-emblem--new__image');
        if (elNewImage) {
            elNewImage.SetImage('');
        }
    }

    var _DisplayMe = function()
    {
        if ( !DEBUG_SKILLGROUP && !DEBUG_PREMIER )
        {
            if ( !_m_cP.bSkillgroupDataReady && !MockAdapter.GetMockData() )
            {
                return false;
            }

            if( MyPersonaAPI.GetElevatedState() !== 'elevated' )
            {
                return false;
            }
        }

        _ResetVisualState();

        var oSkillgroupData = MockAdapter.SkillgroupDataJSO( _m_cP );

        function _r ( min = 0, max = 1000 )
        {
            return Math.ceil( Math.random() * ( ( max - min ) + min ) );
        };

        if ( DEBUG_SKILLGROUP )
        {
            var oldrank, newrank;

            if ( DEBUG_RANKDOWN )
            {
                oldrank = _r( 2, 18 );
                newrank = oldrank - 1;
            }
            else
            {
                oldrank = _r( 1, 17 );
                newrank = oldrank + 1;
            }

            oSkillgroupData = {
                "old_rank": oldrank,
                "new_rank": newrank,                                
                "num_wins": _r( 10, 1000 ),
                "rank_type": "competitive",
                "rank_change": newrank - oldrank
            };
        }
        else if ( DEBUG_PREMIER )
        {
            var oldrating = _r( 4000, 30000 );
            var ratingchange = _r( 200, 550 );

            oSkillgroupData = {
                "old_rank": oldrating,
                "new_rank": DEBUG_RANKDOWN ? Math.max(1000, oldrating - ratingchange) : (oldrating + ratingchange),
                "num_wins": _r( 10, 1000 ),
                "rank_change": DEBUG_RANKDOWN ? -ratingchange : ratingchange,
                "rank_type": "Premier"
            };
        }

        var entry = _GetSkillgroupEntry(oSkillgroupData);
        if (!entry) {
            return false;
        }

        var compWins = Number(entry["num_wins"] || 0);
        var oldRank = Number(entry["old_rank"] || 0);
        var newRank = Number(entry["new_rank"] || 0);
        var currentRank = oldRank < newRank ? newRank : oldRank;

        var mode = (typeof MockAdapter !== 'undefined' && typeof MockAdapter.GetGameModeInternalName === 'function')
            ? MockAdapter.GetGameModeInternalName( true )
            : GameStateAPI.GetGameModeInternalName( true );

        if ( entry["rank_type"] ) {
            mode = entry["rank_type"];
        }

        if ( DEBUG_SKILLGROUP ) {
            mode = 'competitive';
        } else if ( DEBUG_PREMIER ) {
            mode = 'Premier';
        }

        var rating_change = entry["rank_change"] || 0;
        var rating_mismatch = false;

        var oData = {
            currentRank: currentRank,
            compWins: compWins,
            oldRank: oldRank,
            oldRanklInfo: '',
            oldRankDesc: '',
            oldImage: '',
            newRank: newRank,
            newRanklInfo: '',
            newRankDesc: '',
            newImage: '',           
            mode: mode,
            rating_change: rating_change,
            rating_mismatch: rating_mismatch,
            model: ''
        };

        var winsNeededForRank = ( DEBUG_SKILLGROUP || DEBUG_PREMIER || typeof SessionUtil === 'undefined' )
            ? 0
            : Number(SessionUtil.GetNumWinsNeededForRank( oData.mode ) || 0);

        if ( DEBUG_SKILLGROUP || DEBUG_PREMIER )
        {
            _m_cP.SetDialogVariable( 'eom_mode', 'Competitive' );
        }
        else if ( typeof MockAdapter !== 'undefined' && typeof MockAdapter.GetGameModeName === 'function' )
        {
            _m_cP.SetDialogVariable( 'eom_mode', MockAdapter.GetGameModeName( true ) );
        }

        if ( oData.mode === 'survival' && currentRank < 1 )
        {                                                                   
            oData.oldRanklInfo = $.Localize( '#eom-skillgroup-needed-dzgames', _m_cP );
            oData.oldImage = 'file://{images}/icons/skillgroups/dangerzone0.svg';
        }
        else if ( currentRank < 1 && winsNeededForRank > 0 && compWins >= winsNeededForRank )
        {   
            if (oData.mode === 'Premier') {
                oData.oldRanklInfo = $.Localize( '#eom-skillgroup-expired', _m_cP );
            } else {
                var modePrefix = ( oData.mode === 'scrimcomp2v2' ) ? 'wingman' : ( ( oData.mode === 'survival' ) ? 'dangerzone' : 'skillgroup' );
                oData.oldRanklInfo = $.Localize( '#eom-skillgroup-expired', _m_cP );
                oData.oldImage = 'file://{images}/icons/skillgroups/'+modePrefix+'_expired.svg';
            }
        }
        else if ( currentRank < 1 )
        {
            var matchesNeeded = winsNeededForRank - compWins;
            _m_cP.SetDialogVariableInt( 'num_matches', matchesNeeded );
            var winNeededString = ( matchesNeeded === 1 ) ? '#eom-skillgroup-needed-win' : '#eom-skillgroup-needed-wins';
            
            if (oData.mode !== 'Premier') {
                var modePrefix = ( oData.mode === 'scrimcomp2v2' ) ? 'wingman' : ( ( oData.mode === 'survival' ) ? 'dangerzone' : 'skillgroup' );
                oData.oldRanklInfo = $.Localize( winNeededString, _m_cP );
                oData.oldImage = 'file://{images}/icons/skillgroups/'+modePrefix+'0.svg';
            }
        }
        else if ( currentRank >= 1 )
        {
            if ( oData.mode === 'Premier' )
            {
                if ( oldRank !== newRank )
                {
                    _m_pauseBeforeEnd = 5.0;
                    _LoadAndShowRankReveal( oData, (oldRank > newRank) );
                }
            } 
            else 
            {
                var modePrefix = ( oData.mode === 'scrimcomp2v2' ) ? 'wingman' : ( ( oData.mode === 'survival' ) ? 'dangerzone' : 'skillgroup' );
                var displayBaseRank = oldRank >= 1 ? oldRank : currentRank;
                var displayTargetRank = newRank >= 1 ? newRank : currentRank;
                
                oData.oldImage = 'file://{images}/icons/skillgroups/' + modePrefix + displayBaseRank + '.svg';
                oData.oldRanklInfo = $.Localize( ( oData.mode === 'survival' ) ? '#skillgroup_' + displayBaseRank + 'dangerzone' : '#RankName_' + displayBaseRank );
                oData.oldRankDesc = $.Localize( '#eom-skillgroup-name', _m_cP );

                oData.newImage = 'file://{images}/icons/skillgroups/' + modePrefix + displayTargetRank + '.svg';
                oData.newRanklInfo = $.Localize( ( oData.mode === 'survival' ) ? '#skillgroup_' + displayTargetRank + 'dangerzone' : '#RankName_' + displayTargetRank );

                if ( oldRank < newRank )                               
                {
                    _m_pauseBeforeEnd = 3.0;
                    _LoadAndShowRankReveal( oData, false );
                }
                else if ( oldRank > newRank && newRank >= 1 )
                {
                    _m_pauseBeforeEnd = 4.5;
                    _LoadAndShowRankReveal( oData, true );
                }
            }
        }

        if ( oData.mode === 'Premier' ) {
            _FilloutPremierRankData( oData );
            var elPremierBg = _m_cP.FindChildInLayoutFile('id-eom-skillgroup-premier-bg');
            var elEmblem = _m_cP.FindChildInLayoutFile('jsRatingEmblem');
            if (elPremierBg && elEmblem && typeof RatingEmblem !== 'undefined') {
                elPremierBg.SwitchClass('tier', RatingEmblem.GetTierColorClass(elEmblem));
            }
        } else {
            _FilloutRankData( oData );
        }

        var elStandardBg = _m_cP.FindChildInLayoutFile('id-eom-skillgroup-bg');
        if (elStandardBg) elStandardBg.SetHasClass('hide', oData.mode === 'Premier');

        var elPremierBg = _m_cP.FindChildInLayoutFile('id-eom-skillgroup-premier-bg');
        if (elPremierBg) elPremierBg.SetHasClass('hide', oData.mode !== 'Premier');

        var elStandardEmblem = _m_cP.FindChildInLayoutFile('id-eom-skillgroup-emblem');
        if (elStandardEmblem) elStandardEmblem.SetHasClass('hide', oData.mode === 'Premier');
        
        var elPremierRating = _m_cP.FindChildInLayoutFile('jsRatingEmblem');
        if (elPremierRating) elPremierRating.SetHasClass('hide', oData.mode !== 'Premier');

        _m_cP.AddClass( 'eom-skillgroup-show');
    
        return true;
    };


    function _LoadAndShowRankReveal ( oData, bIsRankDown )
    {
        $.Schedule( 1.0, _RevealNewIcon.bind( undefined, oData, bIsRankDown ) );
    }
    
    function _PlayParticles () // TODO: figure out why the engine craps itself sometimes because of the particles. and implement a fix that should work..
    {
        var elModel = _m_cP.FindChildTraverse( 'SkillGroupParticles' );
        if ( !elModel || !elModel.IsValid() )
            return;

        elModel.RemoveClass( 'hidden' );
        elModel.SetCameraPosition( -15.10, 0.00, 0.00 );
        elModel.SetCameraAngles( 0.00,  0.00,  0.00 );
        elModel.AddParticleSystem( 'nuke_sparks1_glow', '', false );
        elModel.AddParticleSystem( 'nuke_sparks1_core', '', false );
    }

    function _RevealNewIcon ( oData, bIsRankDown )
    {
        if ( !_m_cP || !_m_cP.IsValid() )
            return;

        if ( oData.mode === 'Premier' ) {
            var options = {
                root_panel: _m_cP.FindChildInLayoutFile('jsRatingEmblem'),
                leaderboard_details: { score: oData.newRank, matchesWon: oData.compWins },
                do_fx: false,
                presentation: 'digital',
                eom_digipanel_class_override: GetEmblemStyleOverride(oData.newRank),
                full_details: true,
                rating_type: "Premier",
                local_player: true
            };
            var winLossStyle = GetWinLossStyle(oData);
            var elEmblem = _m_cP.FindChildInLayoutFile('jsRatingEmblem');
            if (elEmblem) elEmblem.SwitchClass('winloss', winLossStyle + '-anim');
            PremierRankText(oData);
            SpeedLinesAnim(winLossStyle);
            RatingEmblemAnim(oData, options, winLossStyle);
        } else {
            var elNewImage = _m_cP.FindChildInLayoutFile( 'id-eom-skillgroup-emblem--new__image' );
            if ( elNewImage ) {
                elNewImage.SetImage( oData.newImage );
            }
            
            var elEmblem = _m_cP.FindChildInLayoutFile( 'id-eom-skillgroup-emblem' );
            
            if ( elEmblem ) {
                elEmblem.RemoveClass( "uprank-anim" );
                elEmblem.AddClass( "uprank-anim" );
            }

            var elLabel = _m_cP.FindChildInLayoutFile( "id-eom-skillgroup__current__label" );
            if ( elLabel ) {
                elLabel.text = oData.newRanklInfo;
            }

            if ( bIsRankDown ) 
            {
                $.DispatchEvent( 'PlaySoundEffect', 'UIPanorama.XP.RankDown', 'MOUSE' );
            }
            else 
            {
                _PlayParticles();
                $.DispatchEvent( 'PlaySoundEffect', 'UIPanorama.XP.NewSkillGroup', 'MOUSE' );
            }
        }
    }

    function _FilloutRankData ( oData )
    {
        var winString = ( oData.compWins === 1 ) ? '#eom-skillgroup-win' : '#eom-skillgroup-wins';
        var elDesc = _m_cP.FindChildInLayoutFile( "id-eom-skillgroup__current_wins_desc" );
        if (elDesc) elDesc.text = $.Localize( winString, _m_cP );

        var elWins = _m_cP.FindChildInLayoutFile( "id-eom-skillgroup__current_wins" );
        if (elWins) elWins.text = oData.compWins;

        var elLabel = _m_cP.FindChildInLayoutFile( "id-eom-skillgroup__current__label" );
        if (elLabel) elLabel.text = oData.oldRanklInfo;

        var elRankDesc = _m_cP.FindChildInLayoutFile( "id-eom-skillgroup__current__title" );
        if ( elRankDesc && oData.oldRankDesc )
        {
            elRankDesc.RemoveClass( 'hidden' );
            elRankDesc.text = oData.oldRankDesc;
        }

        var elImage = _m_cP.FindChildInLayoutFile( "id-eom-skillgroup-emblem--current__image" );
        if (elImage) {
            elImage.RemoveClass( 'hidden' );
            elImage.SetImage( oData.oldImage );
        }
    }

    function GetEmblemStyleOverride(new_rating) {
        return new_rating < 1000 ? 'digitpanel-container-3-digit-offset' : new_rating < 10000 ? 'digitpanel-container-4-digit-offset' : '';
    }

    function _FilloutPremierRankData(oData) {
        var options = {
            root_panel: _m_cP.FindChildInLayoutFile('jsRatingEmblem'),
            leaderboard_details: { score: oData.oldRank, matchesWon: oData.compWins },
            do_fx: false,
            rating_type: oData.mode,
            presentation: 'digital',
            eom_digipanel_class_override: GetEmblemStyleOverride(oData.oldRank),
            full_details: true,
            local_player: true
        };
        if (oData.rating_change === 0) {
            if (typeof RatingEmblem !== 'undefined') RatingEmblem.SetXuid(options);
            var winLossStyle = GetWinLossStyle(oData);
            var elEmblem = _m_cP.FindChildInLayoutFile('jsRatingEmblem');
            if (elEmblem) elEmblem.SwitchClass('winloss', winLossStyle + '-anim');
            PremierRankText(oData);
            SpeedLinesAnim(winLossStyle);
            RatingEmblemAnim(oData, options, winLossStyle);
            return;
        }
        if (typeof RatingEmblem !== 'undefined') RatingEmblem.SetXuid(options);
    }

    function PremierRankText(oData) {
        SetWinDescString(oData, _m_cP.FindChildInLayoutFile("id-eom-skillgroup-premier-wins-desc"));
        _m_cP.SetDialogVariable('total-wins', oData.compWins.toString());
        var desc;
        var nPoints;
        if (oData.newRank > 0 && oData.oldRank < 1) {
            desc = $.Localize('#cs_rating_rating_established');
            nPoints = 0;
        }
        else {
            var elEmblem = _m_cP.FindChildInLayoutFile('jsRatingEmblem');
            desc = (elEmblem && typeof RatingEmblem !== 'undefined') ? RatingEmblem.GetEomDescText(elEmblem) : '';
            nPoints = Math.abs(oData.rating_change || 0);
        }

        if (oData.rating_mismatch) {
            _m_cP.SetDialogVariable('premier-desc', $.Localize('#cs_rating_mismatch'));
        }
        else if (desc && desc !== '') {
            _m_cP.SetDialogVariable('premier-desc', desc);
        }

        var elDescPanel = _m_cP.FindChildInLayoutFile('id-eom-skillgroup-premier-desc');
        if (elDescPanel) elDescPanel.SetHasClass('hide', desc === '' || !desc);

        var sPointsString = oData.newRank >= oData.oldRank ? "#eom-premier-points-gained" : "#eom-premier-points-lost";
        _m_cP.SetDialogVariableInt('premier_points', nPoints);
        var elPts = _m_cP.FindChildInLayoutFile('id-eom-skillgroup-premier-points');
        if (elPts) elPts.text = $.Localize(sPointsString, _m_cP);
    }

    function GetWinLossStyle(oData) {
        var winLossStyle = ((oData.newRank === 0) || (oData.newRank > 0 && oData.oldRank < 1) || !oData.rating_change) ?
            'no-points' : (oData.rating_change < 0 ?
            'lost-points' : (oData.rating_change > 0 ?
            'gain-points' : ''));
        return winLossStyle;
    }

    function SpeedLinesAnim(winLossStyle) {
        $.DispatchEvent('PlaySoundEffect', 'UI.Premier.EOM.SlideIn', 'MOUSE');
        $.Schedule(.25, function() {
            if (!_m_cP || !_m_cP.IsValid())
                return;
            var speedLines = _m_cP.FindChildInLayoutFile('id-eom-premier-speed-lines');
            if (speedLines && speedLines.IsValid()) {
                speedLines.SetMovie("file://{resources}/videos/speed_lines.webm");
                speedLines.SwitchClass('winloss', winLossStyle);
                speedLines.SetControls('none');
                speedLines.Play();
            }
        });
    }

    function RatingEmblemAnim(oData, options, winLossStyle) {
        PlayPremierRankSound(winLossStyle);
        $.Schedule(.75, function() {
            var elPanel = _m_cP.FindChildInLayoutFile('id-eom-skillgroup-premier-bg');
            if (!elPanel || !elPanel.IsValid() || !options.root_panel || !options.root_panel.IsValid())
                return;
            if (typeof RatingEmblem !== 'undefined') RatingEmblem.SetXuid(options);
            PremierRankText(oData);
            var elEmblem = _m_cP.FindChildInLayoutFile('jsRatingEmblem');
            if (elEmblem && typeof RatingEmblem !== 'undefined') {
                elPanel.SwitchClass('tier', RatingEmblem.GetTierColorClass(elEmblem));
            }
        });
        var elPanel = _m_cP.FindChildInLayoutFile('id-eom-skillgroup-premier-bg');
        if (elPanel) elPanel.SwitchClass('winloss', winLossStyle);
    }

    function PlayPremierRankSound(winLossStyle) {
        if (winLossStyle === 'no-points') {
            $.DispatchEvent('PlaySoundEffect', 'UI.Premier.EOM.RankNeutral', 'MOUSE');
        }
        else if (winLossStyle === 'lost-points') {
            $.DispatchEvent('PlaySoundEffect', 'UI.Premier.EOM.RankDown', 'MOUSE');
        }
        else {
            $.DispatchEvent('PlaySoundEffect', 'UI.Premier.EOM.RankUp', 'MOUSE');
        }
    }

    function SetWinDescString(oData, elLabel) {
        if (!elLabel) return;
        elLabel.SetDialogVariableInt("matcheswon", oData.compWins);
        switch (oData.mode) {
            case 'Competitive':
                elLabel.text = $.Localize('#eom-skillgroup-map-win:f', elLabel);
                break;
            case 'Wingman':
            case 'Premier':
                elLabel.text = $.Localize('#eom-skillgroup-win:f', elLabel);
                break;
        }
    }

    function _Start() 
    {
        if ( !DEBUG_SKILLGROUP && !DEBUG_PREMIER ) 
        {
            if ( MockAdapter.GetMockData() && !MockAdapter.GetMockData().includes( 'SKILLGROUP' ) )
            {
                _End();
                return;
            }
        }
        
        if ( _DisplayMe() )
        {
            EndOfMatch.SwitchToPanel( 'eom-skillgroup' );
            EndOfMatch.StartDisplayTimer( _m_pauseBeforeEnd );
            $.Schedule( _m_pauseBeforeEnd, _End );
        }
        else
        {
            _End();
            return;
        }
    }

    function _End() 
    {
        EndOfMatch.ShowNextPanel();
    }

    function _Shutdown() {}

    return {
        name: 'eom-skillgroup',
        Start: _Start,
        Shutdown: _Shutdown,
    };
})();

(function () {
    EndOfMatch.RegisterPanelObject( EOM_Skillgroup );
})();